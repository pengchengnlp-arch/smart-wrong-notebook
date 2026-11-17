/**
 * 旧 WebView 内核兼容：App 内嵌 WebView（如 Android 12 系统 WebView，Chromium 114）不支持
 * 较新的 JS API，而 Next.js 自带的 core-js polyfill 以 nomodule 方式注入，支持 ES Module 的
 * 浏览器一律跳过，因此必须在页面代码执行前手动补齐，否则拍照上传等流程会抛
 * "Promise.withResolvers is not a function"。
 *
 * 覆盖的 API 与最低原生支持版本：
 * - Promise.withResolvers：Chromium 119 / Safari 17.4（图片处理、PDF 渲染、pdfjs 内部）
 * - Promise.try：Chromium 134 / Safari 18.2（pdfjs 消息处理）
 * - Uint8Array.fromBase64 / toBase64：Chromium 140 / Safari 18.2（pdfjs 签名校验）
 *
 * 脚本在 <head> 内联执行，先于所有异步加载的页面代码；已原生支持的浏览器不受影响。
 * 注意：仅覆盖主线程，pdfjs 的 Web Worker（pdf.worker.mjs）有独立全局作用域，不受影响。
 */

// 兼容脚本保持静态文本，不向可执行代码中插入序列化值；各分支行为由执行测试验证。
export const BROWSER_COMPAT_SCRIPT = `(function(){try{
if(typeof Promise.withResolvers!=="function"){Promise.withResolvers=function(){var t,e;var r=new Promise(function(n,o){t=n;e=o});return{promise:r,resolve:t,reject:e}}}
if(typeof Promise.try!=="function"){Promise.try=function(f,c){var a=[].slice.call(arguments,2);try{return Promise.resolve(f.apply(c,a))}catch(e){return Promise.reject(e)}}}
if(typeof Uint8Array.fromBase64!=="function"){Uint8Array.fromBase64=function(s){s=String(s).replace(/[\\t\\n\\f\\r ]/g,"");var b=atob(s),n=b.length,u=new Uint8Array(n);for(var i=0;i<n;i++)u[i]=b.charCodeAt(i);return u}}
if(typeof Uint8Array.prototype.toBase64!=="function"){Uint8Array.prototype.toBase64=function(){var s="";for(var i=0;i<this.length;i++)s+=String.fromCharCode(this[i]);return btoa(s)}}
}catch(e){}})();`;
