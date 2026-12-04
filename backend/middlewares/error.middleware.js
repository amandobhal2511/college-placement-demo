export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    const code = err.code ?? err.cause?.code;
    const status = err.status ?? (code === '23505' || code === '23503' ? 409 : 500);
    if (code === 'REDIS_UNAVAILABLE') res.set('Retry-After', '5');
    if (status === 500) console.error('Request failed:', err.name, code ?? 'internal');
    res.status(status).json({
        success: false,
        message: status === 500 ? 'Internal Server Error' : code === '23505' ? 'This record already exists.' : code === '23503' ? 'This record is still referenced. Close the job instead of deleting it.' : err.message
    });
}
