// Error classes that carry an HTTP status. Services throw them; the error handler turns them into JSON.

export class AppError extends Error {
  constructor(status, error, message, details) {
    super(message);
    this.status = status;
    this.error = error; // short name shown as "error" in the response
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message, details) {
    super(400, 'Bad Request', message, details);
  }
}

export class ValidationError extends AppError {
  constructor(details) {
    super(400, 'Validation failed', 'Some fields are not valid', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message) {
    super(401, 'Unauthorized', message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message) {
    super(429, 'Too Many Requests', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message) {
    super(404, 'Not Found', message);
  }
}

export class MethodNotAllowedError extends AppError {
  constructor(method, path, allowed) {
    super(405, 'Method Not Allowed', `Method ${method} is not allowed on ${path}`);
    this.allowed = allowed;
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super(409, 'Conflict', message);
  }
}

// Another server failed, not ours. `cause` is the real reason, printed only in the terminal.
export class BadGatewayError extends AppError {
  constructor(message, cause) {
    super(502, 'Bad Gateway', message);
    this.cause = cause;
  }
}
