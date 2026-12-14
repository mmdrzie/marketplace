import { config } from './index.js';

export interface RateLimitEntry {
  limit: number;
  window: number;
}

export const rateLimits: Record<string, RateLimitEntry> = {
  global: config.rateLimits.global,
  login: config.rateLimits.login,
  register: config.rateLimits.register,
  'otp:send': config.rateLimits.otpSend,
  'otp:verify': config.rateLimits.otpVerify,
  'forgot:password': config.rateLimits.forgotPassword,
  'email:verify': config.rateLimits.verifyEmail,
  'google:verify': config.rateLimits.googleVerify,
  'google:resend': config.rateLimits.googleResend,
  'google:link': config.rateLimits.googleLink,
  'listing:publish': config.rateLimits.publishListing,
  'conversation:create': config.rateLimits.createConversation,
  'message:send': config.rateLimits.sendMessage,
  'article:view': config.rateLimits.articleView,
  ai: config.rateLimits.ai,
  admin: config.rateLimits.admin,
  // Legacy names still used by some routes. Keep them as aliases instead of
  // silently skipping the limit (the middleware warns and allows if missing).
  publishListing: config.rateLimits.publishListing,
  sendMessage: config.rateLimits.sendMessage,
  businessProfile: config.rateLimits.businessProfile,
  'dealer:upgrade': config.rateLimits.publishListing,
  voice: config.rateLimits.voice,
};
