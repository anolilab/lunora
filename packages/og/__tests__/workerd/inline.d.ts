// Vite's `?inline` suffix turns an asset import into its base64 data URL.
declare module "*?inline" {
    const dataUrl: string;
    export default dataUrl;
}
