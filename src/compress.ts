import { createHash } from "crypto";
import { Transform } from "stream";
import {
	createBrotliCompress,
	createDeflate,
	createGzip,
	constants as zlibConstants,
} from "zlib";
import { FFResponse } from "./res";
import { CompressionOptions, FFRequest, RouteHandler } from "./types";

type Encoding = "br" | "gzip" | "deflate";

const DEFAULT_THRESHOLD = 2048;
const DEFAULT_BROTLI_QUALITY = 2;
const DEFAULT_GZIP_LEVEL = 3;
const DEFAULT_MAX_CONCURRENT = 32;
const DEFAULT_CACHE_SIZE = 128;

const CACHE_MAX_BODY = 256 * 1024;
const CACHE_MAX_BYTES = 4 * 1024 * 1024;

const compressedCache = new Map<string, Buffer>();
let cachedBytes = 0;
let activeCompressions = 0;

function cacheGet(key: string) {
	const value = compressedCache.get(key);
	if (value) {
		compressedCache.delete(key);
		compressedCache.set(key, value);
	}
	return value;
}

function cacheSet(key: string, value: Buffer, maxEntries: number) {
	if (maxEntries <= 0 || value.length > CACHE_MAX_BYTES) return;
	const existing = compressedCache.get(key);
	if (existing) {
		compressedCache.delete(key);
		cachedBytes -= existing.length;
	}
	compressedCache.set(key, value);
	cachedBytes += value.length;
	while (compressedCache.size > maxEntries || cachedBytes > CACHE_MAX_BYTES) {
		const oldest = compressedCache.keys().next().value;
		if (oldest === undefined) break;
		cachedBytes -= compressedCache.get(oldest)!.length;
		compressedCache.delete(oldest);
	}
}

function cacheKey(encoding: Encoding, opts: CompressionOptions, body: Buffer) {
	if (
		body.length > CACHE_MAX_BODY ||
		(opts.cacheSize ?? DEFAULT_CACHE_SIZE) <= 0
	)
		return null;
	const quality =
		encoding === "br"
			? (opts.brotliQuality ?? DEFAULT_BROTLI_QUALITY)
			: (opts.gzipLevel ?? DEFAULT_GZIP_LEVEL);
	return `${encoding}:${quality}:${createHash("md5").update(body).digest("hex")}`;
}

function asBuffer(chunk: any, encoding?: BufferEncoding): Buffer {
	if (Buffer.isBuffer(chunk)) return chunk;
	if (typeof chunk === "string") return Buffer.from(chunk, encoding);
	return Buffer.from(chunk);
}

function isCompressible(contentType: string) {
	if (!contentType) return true;
	const type = contentType.split(";")[0].trim().toLowerCase();
	if (/^image\/(?!svg\+xml)/.test(type)) return false;
	if (/^(video|audio)\//.test(type)) return false;
	if (/^font\//.test(type)) return false;
	if (type === "text/event-stream") return false;
	if (type === "application/octet-stream" || type === "application/pdf")
		return false;
	if (
		/^application\/(zip|gzip|x-gzip|x-bzip|x-bzip2|x-xz|x-rar|x-7z|x-tar|x-compress|wasm)$/.test(
			type,
		)
	)
		return false;
	return true;
}

const preference: Record<Encoding, number> = {
	br: 0,
	gzip: 1,
	deflate: 2,
};

function pickEncoding(header: unknown): Encoding | null {
	if (typeof header !== "string" || !header) return null;

	const encodings: Map<Encoding, number> = new Map();
	const explicit = new Set<Encoding>();
	let wildcardQ = -1;

	for (const part of header.split(",")) {
		const [rawName, ...params] = part.trim().split(";");
		const name = rawName.trim().toLowerCase();

		let q = 1;
		for (const param of params) {
			const [key, value] = param.trim().split("=");
			if (key?.toLowerCase() === "q") {
				const parsed = Number.parseFloat(value);
				q = Number.isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), 1);
			}
		}

		if (name === "*") {
			wildcardQ = q;
		} else if (name === "br" || name === "gzip" || name === "deflate") {
			encodings.set(name, q);
			explicit.add(name);
		}
	}

	if (wildcardQ >= 0) {
		for (const name of [
			"br",
			"gzip",
			"deflate",
		] as const) {
			if (!encodings.has(name)) encodings.set(name, wildcardQ);
		}
	}

	let best: Encoding | null = null;
	let bestQ = 0;
	let bestRank = Number.POSITIVE_INFINITY;
	let bestExplicit = false;

	for (const [name, q] of encodings) {
		if (q <= 0) continue;
		const rank = preference[name];
		const isExplicit = explicit.has(name);
		if (
			q > bestQ ||
			(q === bestQ &&
				((isExplicit && !bestExplicit) ||
					(isExplicit === bestExplicit && rank < bestRank)))
		) {
			best = name;
			bestQ = q;
			bestRank = rank;
			bestExplicit = isExplicit;
		}
	}

	return best;
}

function appendVary(res: FFResponse, value: string) {
	const current = res.getHeader("vary");
	if (!current) {
		res.setHeader("vary", value);
		return;
	}
	const values = String(current)
		.split(",")
		.map(item => item.trim().toLowerCase());
	if (!values.includes(value.toLowerCase())) {
		res.setHeader("vary", `${current}, ${value}`);
	}
}

export function compression(
	req: FFRequest,
	res: FFResponse,
	opts: CompressionOptions = {},
) {
	if (req._compression) return;
	req._compression = true;

	if (res.headersSent || res.writableEnded) return;

	const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
	const maxConcurrent = opts.maxConcurrent ?? DEFAULT_MAX_CONCURRENT;
	const cacheSize = opts.cacheSize ?? DEFAULT_CACHE_SIZE;

	const noTransform = () =>
		String(res.getHeader("cache-control") || "")
			.toLowerCase()
			.includes("no-transform");

	if (noTransform()) return;

	const encodingType = pickEncoding(req.headers["accept-encoding"]);
	if (!encodingType) return;

	const originalWrite = res.write;
	const originalEnd = res.end;

	let state: "idle" | "buffering" | "compressing" | "passthrough" = "idle";
	let pending: Buffer[] = [];
	let pendingBytes = 0;
	let compressor: Transform | null = null;
	let paused = false;
	let holdsSlot = false;
	let cacheEntryKey: string | null = null;
	let cacheParts: Buffer[] | null = null;

	const releaseSlot = () => {
		if (!holdsSlot) return;
		holdsSlot = false;
		activeCompressions--;
	};

	const createCompressor = (): Transform => {
		if (encodingType === "br") {
			return createBrotliCompress({
				params: {
					[zlibConstants.BROTLI_PARAM_QUALITY]:
						opts.brotliQuality ?? DEFAULT_BROTLI_QUALITY,
					[zlibConstants.BROTLI_PARAM_LGWIN]: 20,
					[zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
				},
			});
		}
		const level = opts.gzipLevel ?? DEFAULT_GZIP_LEVEL;
		return encodingType === "gzip"
			? createGzip({
					level,
				})
			: createDeflate({
					level,
				});
	};

	const usable = () => {
		if (
			res.statusCode < 200 ||
			res.statusCode === 204 ||
			res.statusCode === 205 ||
			res.statusCode === 304 ||
			req.method === "HEAD"
		)
			return false;
		if (noTransform()) return false;
		if (!isCompressible(String(res.getHeader("content-type") || "")))
			return false;
		const length = res.getHeader("content-length");
		if (length !== undefined && Number(length) < threshold) return false;
		return activeCompressions < maxConcurrent;
	};

	const restore = () => {
		res.write = originalWrite;
		res.end = originalEnd;
	};

	const flushPending = () => {
		const queued = pending;
		pending = [];
		pendingBytes = 0;
		for (const item of queued) compressor!.write(item);
	};

	const flushPendingUncompressed = () => {
		const queued = pending;
		pending = [];
		pendingBytes = 0;
		for (const item of queued) originalWrite.call(res, item);
	};

	const skipCompression = () => {
		state = "passthrough";
		restore();
		flushPendingUncompressed();
	};

	const onResError = (err: Error) => {
		compressor?.destroy(err);
	};

	const onResClose = () => {
		releaseSlot();
		compressor?.destroy();
	};

	const startCompression = () => {
		compressor = createCompressor();
		activeCompressions++;
		holdsSlot = true;
		state = "compressing";

		appendVary(res, "Accept-Encoding");
		res.setHeader("Content-Encoding", encodingType);
		res.removeHeader("Content-Length");
		res.writeHead(res.statusCode);

		compressor.on("data", chunk => {
			cacheParts?.push(chunk);
			paused = true;
			compressor!.pause();
			if (originalWrite.call(res, chunk)) {
				paused = false;
				compressor!.resume();
			} else {
				res.once("drain", () => {
					paused = false;
					compressor?.resume();
				});
			}
		});
		compressor.on("end", () => {
			if (cacheEntryKey && cacheParts) {
				cacheSet(cacheEntryKey, Buffer.concat(cacheParts), cacheSize);
			}
			cacheParts = null;
			releaseSlot();
			originalEnd.call(res);
		});
		compressor.on("error", err => {
			cacheParts = null;
			releaseSlot();
			restore();
			res.destroy(err);
		});
		res.on("error", onResError);
		res.on("close", onResClose);
	};

	const sendUncompressed = (
		buffer?: Buffer,
		enc?: BufferEncoding,
		cb?: () => void,
	) => {
		skipCompression();
		if (cb) res.once("finish", cb);
		return originalEnd.call(res, buffer, enc);
	};

	// @ts-ignore
	res.write = (...args: any[]) => {
		const [chunk, encoding, cb] = args;
		const callback = typeof encoding === "function" ? encoding : cb;
		const enc = typeof encoding === "function" ? undefined : encoding;

		if (state === "passthrough") {
			return originalWrite.call(res, chunk, enc, callback);
		}
		if (state === "compressing") {
			const accepted = compressor!.write(chunk, enc, callback);
			return accepted && !paused;
		}
		if (res.headersSent) {
			skipCompression();
			return originalWrite.call(res, chunk, enc, callback);
		}

		if (state === "idle") {
			const length = res.getHeader("content-length");
			if (length !== undefined) {
				if (!usable()) {
					skipCompression();
					return originalWrite.call(res, chunk, enc, callback);
				}
				startCompression();
				return compressor!.write(chunk, enc, callback);
			}
			state = "buffering";
		}

		const buffer = asBuffer(chunk, enc);
		pending.push(buffer);
		pendingBytes += buffer.length;
		if (callback) callback();

		if (pendingBytes >= threshold) {
			if (!usable()) {
				skipCompression();
				return true;
			}
			startCompression();
			flushPending();
			return !paused;
		}
		return true;
	};

	// @ts-ignore
	res.end = (...args: any[]) => {
		if (res.writableEnded) return res;

		const [chunk, encoding, cb] = args;
		let finalChunk = chunk;
		let finalCb = cb;
		let finalEncoding = encoding;

		if (typeof chunk === "function") {
			finalCb = chunk;
			finalChunk = undefined;
		} else if (typeof encoding === "function") {
			finalCb = encoding;
			finalEncoding = undefined;
		}

		const finalBuffer =
			finalChunk !== undefined
				? asBuffer(finalChunk, finalEncoding)
				: undefined;

		if (state === "passthrough") {
			if (finalCb) res.once("finish", finalCb);
			return originalEnd.call(res, finalChunk, finalEncoding);
		}
		if (state === "compressing") {
			if (finalCb) res.once("finish", finalCb);
			if (finalBuffer !== undefined) compressor!.write(finalBuffer);
			compressor!.end();
			return res;
		}
		if (res.headersSent) {
			skipCompression();
			if (finalCb) res.once("finish", finalCb);
			return originalEnd.call(res, finalChunk, finalEncoding);
		}

		if (state === "idle" && pendingBytes === 0 && finalBuffer !== undefined) {
			const length = res.getHeader("content-length");
			const tooSmall =
				finalBuffer.length < threshold &&
				(length === undefined || Number(length) < threshold);
			if (tooSmall || !usable()) {
				return sendUncompressed(finalBuffer, finalEncoding, finalCb);
			}

			const key = cacheKey(encodingType, opts, finalBuffer);
			const cached = key ? cacheGet(key) : undefined;
			if (cached) {
				appendVary(res, "Accept-Encoding");
				res.setHeader("Content-Encoding", encodingType);
				res.setHeader("Content-Length", cached.length);
				if (finalCb) res.once("finish", finalCb);
				return originalEnd.call(res, cached);
			}

			startCompression();
			cacheEntryKey = key;
			cacheParts = key ? [] : null;
			if (finalCb) res.once("finish", finalCb);
			compressor!.write(finalBuffer);
			compressor!.end();
			return res;
		}

		const total = pendingBytes + (finalBuffer?.length ?? 0);
		if (total < threshold || !usable()) {
			return sendUncompressed(finalBuffer, finalEncoding, finalCb);
		}

		startCompression();
		flushPending();
		if (finalCb) res.once("finish", finalCb);
		if (finalBuffer !== undefined) compressor!.write(finalBuffer);
		compressor!.end();
		return res;
	};
}

export const compressionMiddleware: RouteHandler = (req, res, next) => {
	compression(req, res);
	next();
};
