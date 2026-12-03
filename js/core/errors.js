/**
 * errors.js
 * A single error type for "the user asked for something the rules don't allow".
 *
 * Services throw ValidationError; the UI catches it and shows the message in a toast
 * and, if `fields` is set, next to each invalid form field.
 * Any other Error is treated as an unexpected bug.
 */
class ValidationError extends Error {
  /**
   * @param {string} message  Human-readable summary.
   * @param {Object<string,string>} [fields]  Per-field messages, e.g. { sku: 'SKU already exists.' }
   */
  constructor(message, fields = {}) {
    super(message);
    this.name = 'ValidationError';
    this.fields = fields;
  }
}
