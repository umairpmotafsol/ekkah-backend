export enum USER_STATUS {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  EMAIL_VERIFICATION_PENDING = 'email verification pending',
}

export enum AUTH_PROVIDER {
  EMAIL = 'email',
  GOOGLE = 'google',
  APPLE = 'apple',
  GUEST = 'guest',
}

export enum CREATED_BY {
  ADMIN = 'admin',
  USER = 'signup',
}

export enum USER_NAME_OPTIONS {
  NAME = 'name',
  PRICE = 'contactNumber',
  CITY = 'city',
  STATE = 'state',
  STATUS = 'status',
}
