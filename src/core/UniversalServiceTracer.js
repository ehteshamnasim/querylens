class UniversalServiceTracer {
  constructor(queryLens) {
    this.queryLens = queryLens;
    this.tracedClasses = new Set();
    this.originalRequire = null;
  }

  autoTraceServices() {
    console.log('🔧 Setting up UNIVERSAL service tracing for ALL Node.js frameworks...');
    
    // Universal module interception
    this.patchModuleSystem();
    
    // Scan existing modules
    setTimeout(() => {
      this.scanAllLoadedModules();
    }, 2000);
    
    // Setup manual helpers
    this.setupUniversalHelpers();
    
    console.log('✅ Universal service tracing active for ALL frameworks');
  }

  patchModuleSystem() {
    const Module = require('module');
    this.originalRequire = Module.prototype.require;
    
    const self = this;
    
    Module.prototype.require = function(id) {
      const result = self.originalRequire.apply(this, arguments);
      
      // Process local modules only
      if (typeof id === 'string' && !id.includes('node_modules') && !id.includes('querylens')) {
        setTimeout(() => {
          self.processAnyModule(result, id);
        }, 100);
      }
      
      return result;
    };
  }

  processAnyModule(moduleExports, modulePath) {
    if (!moduleExports) return;
    
    // Handle all export patterns
    const candidates = [];
    
    // CommonJS: module.exports = Class
    if (typeof moduleExports === 'function' && moduleExports.name) {
      candidates.push(moduleExports);
    }
    
    // CommonJS: module.exports = { Class1, Class2 }
    if (typeof moduleExports === 'object') {
      Object.values(moduleExports).forEach(exp => {
        if (typeof exp === 'function' && exp.name) {
          candidates.push(exp);
        }
      });
    }
    
    // ES6: export default Class
    if (moduleExports.default && typeof moduleExports.default === 'function') {
      candidates.push(moduleExports.default);
    }
    
    // Process each candidate
    candidates.forEach(ClassConstructor => {
      if (this.shouldTraceClass(ClassConstructor.name, ClassConstructor)) {
        this.traceAnyClass(ClassConstructor, ClassConstructor.name, modulePath);
      }
    });
  }

  shouldTraceClass(className, ClassConstructor) {
    if (!className || !ClassConstructor.prototype) return false;
    if (this.tracedClasses.has(className)) return false;
    
    // Universal service patterns for ALL frameworks
    const patterns = [
      // Common service patterns
      /Service$/i, /Services$/i,
      /Controller$/i, /Controllers$/i,
      /Repository$/i, /Repositories$/i,
      /Manager$/i, /Managers$/i,
      /Handler$/i, /Handlers$/i,
      /Provider$/i, /Providers$/i,
      /Client$/i, /Clients$/i,
      /Gateway$/i, /Gateways$/i,
      /Processor$/i, /Processors$/i,
      /Helper$/i, /Helpers$/i,
      /Util$/i, /Utils$/i, /Utility$/i,
      /Adapter$/i, /Adapters$/i,
      /Facade$/i, /Facades$/i,
      /Model$/i, /Models$/i,
      /DAO$/i, /DAOs$/i,
      /Logic$/i,
      /Worker$/i, /Workers$/i,
      /Job$/i, /Jobs$/i,
      /Task$/i, /Tasks$/i,
      
      // Framework-specific patterns
      /Route$/i, /Routes$/i,           // Express/Fastify routes
      /Middleware$/i,                  // All frameworks
      /Plugin$/i, /Plugins$/i,         // Fastify plugins
      /Guard$/i, /Guards$/i,           // NestJS guards
      /Interceptor$/i, /Interceptors$/i, // NestJS interceptors
      /Pipe$/i, /Pipes$/i,             // NestJS pipes
      /Filter$/i, /Filters$/i,         // NestJS filters
      /Resolver$/i, /Resolvers$/i,     // GraphQL resolvers
      /Schema$/i, /Schemas$/i,         // Mongoose/GraphQL schemas
      /Action$/i, /Actions$/i,         // Redux/Vuex actions
      /Store$/i, /Stores$/i,           // State management
      /Command$/i, /Commands$/i,       // CQRS commands
      /Query$/i, /Queries$/i,          // CQRS queries
      /Event$/i, /Events$/i,           // Event handling
      /Saga$/i, /Sagas$/i,            // Redux sagas
      /Effect$/i, /Effects$/i,         // Side effects
      /Listener$/i, /Listeners$/i,     // Event listeners
      /Observer$/i, /Observers$/i,     // Observer pattern
      /Strategy$/i, /Strategies$/i,    // Strategy pattern
      /Factory$/i, /Factories$/i,      // Factory pattern
      /Builder$/i, /Builders$/i,       // Builder pattern
      /Validator$/i, /Validators$/i,   // Validation
      /Serializer$/i, /Serializers$/i, // Serialization
      /Parser$/i, /Parsers$/i,         // Parsing
      /Formatter$/i, /Formatters$/i,   // Formatting
      /Transformer$/i, /Transformers$/i, // Data transformation
      /Converter$/i, /Converters$/i,   // Data conversion
      /Mapper$/i, /Mappers$/i,         // Object mapping
      /Decorator$/i, /Decorators$/i,   // Decorator pattern
      /Proxy$/i, /Proxies$/i,          // Proxy pattern
      /Mixin$/i, /Mixins$/i,           // Mixins
      /Extension$/i, /Extensions$/i,   // Extensions
      /Module$/i, /Modules$/i,         // Modules
      /Component$/i, /Components$/i,   // Components
      /Widget$/i, /Widgets$/i,         // Widgets
      /Element$/i, /Elements$/i        // Elements
    ];
    
    return patterns.some(pattern => pattern.test(className));
  }

  traceAnyClass(ClassConstructor, className, modulePath) {
    this.tracedClasses.add(className);
    
    const prototype = ClassConstructor.prototype;
    if (!prototype) return;
    
    const methods = Object.getOwnPropertyNames(prototype);
    let patchedCount = 0;
    
    methods.forEach(methodName => {
      if (methodName === 'constructor') return;
      if (methodName.startsWith('_')) return; // Skip private
      if (methodName.startsWith('__')) return; // Skip dunder
      
      const originalMethod = prototype[methodName];
      if (typeof originalMethod !== 'function') return;
      
      const queryLens = this.queryLens;
      const spanType = this.getUniversalSpanType(className);
      
      prototype[methodName] = function(...args) {
        const spanName = `${className}.${methodName}`;
        
        console.log(`🔍 Tracing: ${spanName}`);
        
        const span = queryLens?.tracer?.addSpan(spanName, spanType, {
          class: className,
          method: methodName,
          module: modulePath,
          framework: detectFramework(),
          args: args.length
        });
        
        try {
          const result = originalMethod.apply(this, args);
          
          // Handle both sync and async
          if (result && typeof result.then === 'function') {
            return result
              .then(res => {
                if (span) queryLens.tracer.endSpan(span, summarizeResult(res));
                console.log(`✅ Completed: ${spanName}`);
                return res;
              })
              .catch(err => {
                if (span) queryLens.tracer.endSpan(span, null, err);
                console.log(`❌ Failed: ${spanName} - ${err.message}`);
                throw err;
              });
          } else {
            if (span) queryLens.tracer.endSpan(span, summarizeResult(result));
            console.log(`✅ Completed: ${spanName}`);
            return result;
          }
        } catch (error) {
          if (span) queryLens.tracer.endSpan(span, null, error);
          console.log(`❌ Failed: ${spanName} - ${error.message}`);
          throw error;
        }
      };
      
      patchedCount++;
    });
    
    if (patchedCount > 0) {
      console.log(`✅ Traced ${className} (${patchedCount} methods)`);
    }
  }

  scanAllLoadedModules() {
    console.log('🔍 Scanning all loaded modules...');
    
    const moduleKeys = Object.keys(require.cache);
    let scannedCount = 0;
    
    moduleKeys.forEach(modulePath => {
      if (modulePath.includes('node_modules') || modulePath.includes('querylens')) return;
      
      try {
        const moduleCache = require.cache[modulePath];
        if (moduleCache?.exports) {
          this.processAnyModule(moduleCache.exports, modulePath);
          scannedCount++;
        }
      } catch (error) {
        // Skip
      }
    });
    
    console.log(`✅ Scanned ${scannedCount} application modules`);
  }

  getUniversalSpanType(className) {
    const lowerName = className.toLowerCase();
    
    // Primary categorization
    if (lowerName.includes('controller')) return 'controller';
    if (lowerName.includes('service')) return 'service';
    if (lowerName.includes('repository') || lowerName.includes('dao')) return 'repository';
    if (lowerName.includes('manager')) return 'manager';
    if (lowerName.includes('handler')) return 'handler';
    if (lowerName.includes('provider')) return 'provider';
    if (lowerName.includes('client')) return 'client';
    if (lowerName.includes('gateway')) return 'gateway';
    if (lowerName.includes('processor') || lowerName.includes('worker')) return 'processor';
    if (lowerName.includes('helper') || lowerName.includes('util')) return 'utility';
    if (lowerName.includes('adapter')) return 'adapter';
    if (lowerName.includes('facade')) return 'facade';
    if (lowerName.includes('model')) return 'model';
    if (lowerName.includes('middleware')) return 'middleware';
    if (lowerName.includes('guard')) return 'guard';
    if (lowerName.includes('interceptor')) return 'interceptor';
    if (lowerName.includes('resolver')) return 'resolver';
    if (lowerName.includes('route')) return 'route';
    if (lowerName.includes('plugin')) return 'plugin';
    if (lowerName.includes('validator')) return 'validator';
    if (lowerName.includes('transformer')) return 'transformer';
    if (lowerName.includes('parser')) return 'parser';
    if (lowerName.includes('formatter')) return 'formatter';
    if (lowerName.includes('factory')) return 'factory';
    if (lowerName.includes('builder')) return 'builder';
    if (lowerName.includes('command')) return 'command';
    if (lowerName.includes('query')) return 'query';
    if (lowerName.includes('event')) return 'event';
    if (lowerName.includes('listener')) return 'listener';
    if (lowerName.includes('observer')) return 'observer';
    if (lowerName.includes('strategy')) return 'strategy';
    if (lowerName.includes('decorator')) return 'decorator';
    if (lowerName.includes('proxy')) return 'proxy';
    
    return 'component';
  }

  setupUniversalHelpers() {
    // Global helpers for manual tracing
    global.traceClass = (ClassConstructor, customName) => {
      const className = customName || ClassConstructor.name || 'UnknownClass';
      this.traceAnyClass(ClassConstructor, className, 'manual');
      console.log(`✅ Manually traced: ${className}`);
    };
    
    global.traceFunction = (fn, name, type = 'function') => {
      const queryLens = this.queryLens;
      
      return function(...args) {
        const span = queryLens?.tracer?.addSpan(name, type, { 
          framework: detectFramework(),
          argsCount: args.length 
        });
        
        try {
          const result = fn.apply(this, args);
          
          if (result && typeof result.then === 'function') {
            return result
              .then(res => {
                if (span) queryLens.tracer.endSpan(span, res);
                return res;
              })
              .catch(err => {
                if (span) queryLens.tracer.endSpan(span, null, err);
                throw err;
              });
          } else {
            if (span) queryLens.tracer.endSpan(span, result);
            return result;
          }
        } catch (error) {
          if (span) queryLens.tracer.endSpan(span, null, error);
          throw error;
        }
      };
    };
    
    console.log('✅ Universal tracing helpers available: global.traceClass(), global.traceFunction()');
  }

  stop() {
    // Restore original require
    if (this.originalRequire) {
      const Module = require('module');
      Module.prototype.require = this.originalRequire;
    }
    
    this.tracedClasses.clear();
    delete global.traceClass;
    delete global.traceFunction;
    
    console.log('🛑 Universal service tracing stopped');
  }
}

// Helper functions
function detectFramework() {
  try {
    if (require.cache[require.resolve('@nestjs/core')]) return 'nestjs';
  } catch {}
  
  try {
    if (require.cache[require.resolve('fastify')]) return 'fastify';
  } catch {}
  
  try {
    if (require.cache[require.resolve('express')]) return 'express';
  } catch {}
  
  try {
    if (require.cache[require.resolve('koa')]) return 'koa';
  } catch {}
  
  try {
    if (require.cache[require.resolve('@hapi/hapi')]) return 'hapi';
  } catch {}
  
  return 'node';
}

function summarizeResult(result) {
  if (!result) return null;
  
  if (Array.isArray(result)) {
    return { type: 'array', length: result.length };
  }
  
  if (typeof result === 'object') {
    return { 
      type: 'object', 
      keys: Object.keys(result).slice(0, 3),
      hasId: !!result.id,
      hasData: Object.keys(result).length > 0
    };
  }
  
  return { type: typeof result, value: String(result).substring(0, 50) };
}

module.exports = UniversalServiceTracer;