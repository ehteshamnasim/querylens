class Config {
  constructor(options = {}) {
    this.options = {
      maxQueries: 1000,
      port: 3456,
      autoLaunch: false, // Disabled by default
      detectN1: true,
      slowQueryThreshold: 1000, // ms
      enableConsoleLog: true,
      enableFileLog: true,
      enableTracing: true, 
      enableServiceTracing: true, 

      ...options
    };
  }

  get(key) {
    return this.options[key];
  }

  set(key, value) {
    this.options[key] = value;
  }

  getAll() {
    return { ...this.options };
  }
}

module.exports = Config;