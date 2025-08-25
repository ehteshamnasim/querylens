/**
 * Trace any function call
 */
function trace(name, type = 'function') {
  return function(target, propertyKey, descriptor) {
    if (!descriptor) {
      // Handle class decorator
      return target;
    }

    const originalMethod = descriptor.value;

    descriptor.value = function(...args) {
      const { getQueryLens } = require('../../index');
      const queryLens = getQueryLens();
      
      if (!queryLens?.tracer) {
        return originalMethod.apply(this, args);
      }

      const spanName = name || `${this.constructor.name}.${propertyKey}`;
      const span = queryLens.tracer.addSpan(spanName, type, {
        class: this.constructor.name,
        method: propertyKey,
        args: args.length
      });

      try {
        const result = originalMethod.apply(this, args);
        
        if (result && typeof result.then === 'function') {
          return result
            .then(res => {
              queryLens.tracer.endSpan(span, res);
              return res;
            })
            .catch(err => {
              queryLens.tracer.endSpan(span, null, err);
              throw err;
            });
        } else {
          queryLens.tracer.endSpan(span, result);
          return result;
        }
      } catch (error) {
        queryLens.tracer.endSpan(span, null, error);
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Trace service calls
 */
function traceService(name) {
  return trace(name, 'service');
}

/**
 * Trace repository calls
 */
function traceRepository(name) {
  return trace(name, 'repository');
}

/**
 * Trace business logic
 */
function traceBusiness(name) {
  return trace(name, 'business');
}

/**
 * Manual tracing function
 */
function withTrace(name, type, fn) {
  const { getQueryLens } = require('../../index');
  const queryLens = getQueryLens();
  
  if (!queryLens?.tracer) {
    return fn();
  }

  return queryLens.tracer.withSpan(name, type, fn);
}

module.exports = {
  trace,
  traceService,
  traceRepository,
  traceBusiness,
  withTrace
};