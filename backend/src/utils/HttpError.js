class HttpError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} message
   */
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = "HttpError";
  }
}

module.exports = { HttpError };
