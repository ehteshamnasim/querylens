const fs = require('fs');
const { EventEmitter } = require('events');

class FileWatcher extends EventEmitter {
  constructor(filePath) {
    super();
    this.filePath = filePath;
    this.watcher = null;
    this.isWatching = false;
  }

  /**
   * Start watching file for changes
   */
  start() {
    if (this.isWatching) return;

    try {
      this.watcher = fs.watchFile(this.filePath, { interval: 1000 }, (curr, prev) => {
        if (curr.mtime > prev.mtime) {
          this.emit('fileChanged', this.filePath);
        }
      });
      
      this.isWatching = true;
      console.log('👁️  File watcher started');
    } catch (error) {
      console.error('FileWatcher: Error starting watcher:', error.message);
    }
  }

  /**
   * Stop watching file
   */
  stop() {
    if (!this.isWatching) return;

    try {
      if (this.watcher) {
        fs.unwatchFile(this.filePath);
        this.watcher = null;
      }
      this.isWatching = false;
      console.log('👁️  File watcher stopped');
    } catch (error) {
      console.error('FileWatcher: Error stopping watcher:', error.message);
    }
  }
}

module.exports = FileWatcher;