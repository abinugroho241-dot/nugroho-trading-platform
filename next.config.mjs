/** Keep the historical downloader as a Node.js external dependency.
 * Its optional validator pretty-print plugins are not used by the API.
 */
const nextConfig = {
  serverExternalPackages: ["dukascopy-node", "fastest-validator"]
};
export default nextConfig;
