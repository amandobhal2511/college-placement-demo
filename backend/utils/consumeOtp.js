import redis from './redis.js';
import bcrypt from 'bcrypt';

export async function consumeOtp(key, otp) {
  const hash = await redis.get(key);
  if (!hash || !await bcrypt.compare(otp, hash)) return false;
  // Comparing the exact hash also protects a newer OTP from an older verifier.
  return (await redis.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, key, hash)) === 1;
}
