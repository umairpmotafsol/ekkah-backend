export interface EnvConfig {
  [key: string]: string;

  //BASIC CREDENTIALS
  PORT: string;
  APP_NAME: string;
  APP_VERSION: string;
  WEB_HOSTED_URL: string;
  API_HOSTED_URL: string;

  // JWT CREDENTIALS
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;

  // ENCRYPTION CREDENTIALS
  ENCRYPTION_KEY: string;
  ENCRYPTION_IV_LENGTH: string;

  // DATABASE CREDENTIALS
  MONGODB_URI: string;
  MONGODB_PASSWORD: string;

  // EMAIL CREDENTIALS
  EMAIL_PROVIDER: string;
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  SMTP_USE_TLS: string;
  SMTP_FROM_EMAIL: string;

  // AWS CREDENTIALS
  AWS_REGION: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_BUCKET_NAME: string;
  AWS_BUCKET_LINK: string;

  // SWAGGER CREDENTIALS
  SWAGGER_USERNAME: string;
  SWAGGER_PASSWORD: string;


  // UPS CREDENTIALS
  UPS_CLIENT_ID: string;
  UPS_CLIENT_SECRET: string;

  // EMAIL OTP
  OTP_EXPIRES_SECONDS: string;
  OTP_RESEND_SECONDS: string;
  OTP_MAX_ATTEMPTS: string;

  // GOOGLE SIGN-IN
  GOOGLE_CLIENT_IDS: string;

  //THROTTLER
  THROTTLER_TTL_SECONDS: string;
  THROTTLER_LIMIT: string;
}
