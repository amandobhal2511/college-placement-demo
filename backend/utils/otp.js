import crypto from "crypto";
import bcrypt from "bcrypt";

export const generateOTP = () => {
    return crypto.randomInt(100000, 1000000).toString();
};

export const hashOTP = async (otp) => {
    return await bcrypt.hash(otp, 10);
};


