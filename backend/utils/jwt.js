import jwt from "jsonwebtoken";

export function generateAccessToken(userId, role, version = 0) {
    return jwt.sign(
        {
            sub: userId,
            role: role,
            version
        },
        process.env.JWT_SECRET,
        {
            expiresIn: "15m"
        }
    );
}

export function verifyAccessToken(token) {
    return jwt.verify(
        token,
        process.env.JWT_SECRET,
        { algorithms: ['HS256'] }
    );
}
