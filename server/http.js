export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.') || 'form', issue.message]));
    throw new HttpError(422, result.error.issues[0].message, details);
  }
  return result.data;
}
