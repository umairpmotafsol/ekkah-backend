// EMAIL ENUMS
// Values must match the .ejs file names under src/views/email
export enum EmailTemplate {
  FORGOT_PASSWORD = 'forgot-password',
  RESET_PASSWORD = 'reset-password',
  SEND_OTP = 'send-otp',
}

// Keys must match EmailTemplate keys, EmailService resolves the subject by key
export enum EmailSubject {
  FORGOT_PASSWORD = 'Reset your password',
  RESET_PASSWORD = 'Your password has been changed',
  SEND_OTP = 'Your Frnakh sign-in code',
}

// FILESIZE ENUMS
export enum FileSize {
  FIVE_MB = 5_000_000, // 5 MB
  TEN_MB = 10_000_000, // 10 MB
  TWENTY_MB = 20_000_000, // 20 MB
  FIFTY_MB = 50_000_000, // 50 MB
}

// Stored in the JWT so a refresh token cannot be used as an access token, and the reverse
export enum TOKEN_TYPE {
  ACCESS = 'access',
  REFRESH = 'refresh',
}

export enum SYSTEM_COOKIES {
  ACCESS_TOKEN = '_ATU',
  REFRESH_TOKEN = '_RTU',
}

export enum SEARCH_CAPABILITIES {
  CONTAINS = 'contains',
  ABSOLUTE = 'absolute',
  NOT_CONTAINS = 'notContains',
  GREATER_THAN = 'greaterThan',
  LESS_THEN = 'lessThan',
  EQUAL_TO = 'equalTo',
  NOT_EQUAL_TO = 'notEqualTo',
}

export enum SORT_ORDER {
  ASC = 'ASC',
  DESC = 'DESC',
}
