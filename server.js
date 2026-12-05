/**
 * Simple HTTP server for the DORA Major Incident Assessment Tool
 *
 * This script creates a local HTTP server to serve the tool's files.
 * It automatically finds an available port if the default port is in use.
 *
 * Run it with `node server.js`. Requiring it (for example from the tests)
 * only defines the functions below; it does not start a server.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

// Default port to try
const DEFAULT_PORT = 8080;

/**
 * Content type for a file path, by extension (text/html if unknown)
 * @param {string} filePath
 * @returns {string}
 */
function contentTypeFor(filePath) {
  // Get the file extension
  const extname = path.extname(filePath);
  let contentType = "text/html";

  // Set the content type based on the file extension
  switch (extname) {
    case ".js":
      contentType = "text/javascript";
      break;
    case ".css":
      contentType = "text/css";
      break;
    case ".json":
      contentType = "application/json";
      break;
    case ".png":
      contentType = "image/png";
      break;
    case ".jpg":
      contentType = "image/jpg";
      break;
  }
  return contentType;
}

/**
 * Builds the request handler that serves files from a directory
 * @param {string} [rootDir] - Directory to serve (defaults to the current directory)
 * @returns {function(http.IncomingMessage, http.ServerResponse): void}
 */
function createRequestHandler(rootDir) {
  const root = path.resolve(rootDir || ".");

  return (req, res) => {
    // Get the file path and prevent path traversal
    let filePath = "." + req.url;
    if (filePath === "./") {
      filePath = "./index.html";
    }
    filePath = path.normalize(filePath);
    const resolved = path.resolve(root, filePath);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    const contentType = contentTypeFor(filePath);

    // Read the file
    fs.readFile(resolved, (error, content) => {
      if (error) {
        if (error.code === "ENOENT") {
          // File not found
          fs.readFile(path.join(root, "404.html"), (err404, content404) => {
            res.writeHead(404, { "Content-Type": "text/html" });
            res.end(content404 || "<h1>404 - Not Found</h1>", "utf-8");
          });
        } else {
          // Server error
          res.writeHead(500);
          res.end("Internal Server Error");
        }
      } else {
        // Success
        res.writeHead(200, { "Content-Type": contentType });
        res.end(content, "utf-8");
      }
    });
  };
}

/**
 * Starts listening, trying the next port each time the current one is busy.
 * The handlers are registered once so that repeated retries do not stack up
 * duplicate listeners.
 * @param {http.Server} server
 * @param {number} [startPort]
 * @param {Console} [logger]
 */
function listenWithRetry(server, startPort, logger) {
  const log = logger || console;
  let port = startPort || DEFAULT_PORT;

  server.on("listening", () => {
    log.log(`Server running at http://localhost:${port}/`);
    log.log("Press Ctrl+C to stop the server");
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      log.log(`Port ${port} is busy, trying ${port + 1}...`);
      port += 1;
      server.listen(port);
    } else {
      log.error("Server error:", err);
    }
  });

  // Start the server
  server.listen(port);
}

if (require.main === module) {
  listenWithRetry(http.createServer(createRequestHandler()), DEFAULT_PORT);
}

module.exports = {
  DEFAULT_PORT,
  contentTypeFor,
  createRequestHandler,
  listenWithRetry,
};
