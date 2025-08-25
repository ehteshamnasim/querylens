const QueryLens = require('./src/core/QueryLens');

let instance = null;

function initQueryLens(options = {}) {
  if (instance) {
    console.warn('⚠️  QueryLens already initialized');
    return instance;
  }

  try {
    instance = new QueryLens(options);
    instance.start();
    return instance;
  } catch (error) {
    console.error('❌ Failed to initialize QueryLens:', error.message);
    return null;
  }
}

function stopQueryLens() {
  if (instance) {
    instance.stop();
    instance = null;
  }
}

// Lazy loading functions
function setupPostgreSQL() {
  const setup = require('./src/adapters/PostgreSQLSetup');
  return setup();
}

function setupTypeORM() {
  const setup = require('./src/adapters/TypeORMSetup');
  return setup();
}

function setupMySQL() {
  const setup = require('./src/adapters/MySQLSetup');
  return setup();
}

module.exports = {
  initQueryLens,
  stopQueryLens,
  getQueryLens: () => instance,
  
  // Database setups
  setupPostgreSQL,
  setupTypeORM,  
  setupMySQL,
  
  // Tracing utilities
  getMiddleware: () => instance?.getMiddleware(),
  tracer: () => instance?.tracer,
  
  QueryLens
};