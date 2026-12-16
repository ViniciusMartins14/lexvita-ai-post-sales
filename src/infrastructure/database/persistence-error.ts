export class PersistenceError extends Error {
  constructor() {
    // Do not attach raw driver errors: they can contain SQL, parameters or credentials.
    super('Persistence unavailable');
    this.name = 'PersistenceError';
  }
}
