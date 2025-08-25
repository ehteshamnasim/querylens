class UniversalServiceTracer {
  constructor(queryLens) {
    this.queryLens = queryLens;
    this.tracedClasses = new Set();
  }

  /**
   * Universal auto-tracing for any Node.js app
   */
  autoTraceServices() {
    // Method 1: Module.prototype patching (works everywhere)
    this.patchModuleRequire();
    
    // Method 2: Class prototype scanning (works everywhere)  
    setTimeout(() => {
      this.scanLoadedModules();
    }, 3000);
    
    // Method 3: Manual registration helper
    this.setupManualTracing();
    
    console.log('✅ Universal service tracing enabled for all Node.js frameworks');
  }

  /**
   * Patch require() to auto-trace new classes
   */
  patchModuleRequire() {
    const Module = require('module');
    const originalRequire = Module.prototype.require;
    
    Module.prototype.require = function(id) {
      const result = originalRequire.apply(this, arguments);
      
      // Skip node_modules and built-ins
      if (id.startsWith('.') || id.startsWith('/')) {
        this.queryLens?.serviceTracer?.analyzeAndPatchModule(result, id);
      }
      
      return result;
    }.bind({ queryLens: this.queryLens });
  }

  /**
   * Analyze and patch a loaded module
   */
  analyzeAndPatchModule(moduleExports, modulePath) {
    if (!moduleExports || typeof moduleExports !== 'object') return;
    
    // Check all exports
    Object.keys(moduleExports).forEach(exportName => {
      const exportedItem = moduleExports[exportName];
      
      if (typeof exportedItem === 'function') {
        const className = exportedItem.name;
        
        // Auto-detect service patterns
        if (this.isServiceClass(className, exportedItem)) {
          this.patchServiceClass(exportedItem, className, modulePath);
        }
      }
    });
  }

  /**
   * Detect if a class should be traced
   */
  isServiceClass(className, ClassConstructor) {
    if (!className || !ClassConstructor.prototype) return false;
    
    // Common service patterns
    const servicePatterns = [
      /Service$/,        // UserService, OrderService
      /Controller$/,     // UserController, ApiController  
      /Repository$/,     // UserRepository, DataRepository
      /Manager$/,        // UserManager, DataManager
      /Handler$/,        // EventHandler, CommandHandler
      /Provider$/,       // DataProvider, AuthProvider
      /Client$/,         // ApiClient, DatabaseClient
      /Gateway$/,        // PaymentGateway, EmailGateway
      /Processor$/,      // OrderProcessor, PaymentProcessor
      /Helper$/,         // DatabaseHelper, UtilHelper
      /Util$/,           // DatabaseUtil, CacheUtil
      /Adapter$/,        // DatabaseAdapter, ApiAdapter
      /Facade$/          // DatabaseFacade, ApiFacade
    ];
    
    return servicePatterns.some(pattern => pattern.test(className));
  }

  /**
   * Patch a service class for tracing
   */
  patchServiceClass(ClassConstructor, className, modulePath) {
    if (this.tracedClasses.has(className)) return;
    this.tracedClasses.add(className);
    
    const prototype = ClassConstructor.prototype;
    const methodNames = Object.getOwnPropertyNames(prototype);
    
    let patchedMethods = 0;
    
    methodNames.forEach(methodName => {
      if (methodName === 'constructor') return;
      if (methodName.startsWith('_')) return; // Skip private methods
      
      const method = prototype[methodName];
      if (typeof method !== 'function') return;
      
      // Patch the method
      const originalMethod = method;
      const spanType = this.getSpanType(className);
      const queryLens = this.queryLens;
      
      prototype[methodName] = async function(...args) {
        const spanName = `${className}.${methodName}`;
        
        // Add span to current trace
        const span = queryLens?.tracer?.addSpan(spanName, spanType, {
          class: className,
          method: methodName,
          module: modulePath,
          args: args.length
        });
        
        try {
          const result = await originalMethod.apply(this, args);
          
          if (span) {
            queryLens.tracer.endSpan(span, this.summarizeResult(result));
          }
          
          return result;
        } catch (error) {
          if (span) {
            queryLens.tracer.endSpan(span, null, error);
          }
          throw error;
        }
      };
      
      patchedMethods++;
    });
    
    if (patchedMethods > 0) {
      console.log(`✅ Traced ${className} (${patchedMethods} methods)`);
    }
  }

  /**
   * Summarize result for tracing (avoid large objects)
   */
  summarizeResult(result) {
    if (!result) return null;
    
    if (Array.isArray(result)) {
      return { type: 'array', length: result.length };
    }
    
    if (typeof result === 'object') {
      return { 
        type: 'object', 
        keys: Object.keys(result).slice(0, 5),
        hasId: !!result.id 
      };
    }
    
    return { type: typeof result, value: String(result).substring(0, 100) };
  }

  /**
   * Scan already loaded modules
   */
  scanLoadedModules() {
    const loadedModules = Object.keys(require.cache);
    
    loadedModules.forEach(modulePath => {
      if (modulePath.includes('node_modules')) return;
      if (modulePath.includes('query-tracer')) return; // Avoid self-tracing
      
      try {
        const moduleCache = require.cache[modulePath];
        if (moduleCache?.exports) {
          this.analyzeAndPatchModule(moduleCache.exports, modulePath);
        }
      } catch (error) {
        // Skip problematic modules
      }
    });
  }

  /**
   * Manual tracing registration
   */
  setupManualTracing() {
    // Make global helper available
    global.traceService = (ClassConstructor, className) => {
      this.patchServiceClass(ClassConstructor, className || ClassConstructor.name, 'manual');
    };
    
    global.traceFunction = (fn, name, type = 'function') => {
      const queryLens = this.queryLens;
      
      return async function(...args) {
        const span = queryLens?.tracer?.addSpan(name, type, { args: args.length });
        
        try {
          const result = await fn.apply(this, args);
          if (span) queryLens.tracer.endSpan(span, result);
          return result;
        } catch (error) {
          if (span) queryLens.tracer.endSpan(span, null, error);
          throw error;
        }
      };
    };
  }

  /**
   * Determine span type based on class name
   */
  getSpanType(className) {
    if (/Controller$/.test(className)) return 'controller';
    if (/Service$/.test(className)) return 'service';  
    if (/Repository$/.test(className)) return 'repository';
    if (/Manager$/.test(className)) return 'manager';
    if (/Handler$/.test(className)) return 'handler';
    if (/Provider$/.test(className)) return 'provider';
    if (/Client$/.test(className)) return 'client';
    if (/Gateway$/.test(className)) return 'gateway';
    if (/Processor$/.test(className)) return 'processor';
    if (/Helper$|Util$/.test(className)) return 'utility';
    if (/Adapter$/.test(className)) return 'adapter';
    if (/Facade$/.test(className)) return 'facade';
    return 'component';
  }

  /**
   * Stop tracing and cleanup
   */
  stop() {
    this.tracedClasses.clear();
    delete global.traceService;
    delete global.traceFunction;
  }
}

module.exports = UniversalServiceTracer;