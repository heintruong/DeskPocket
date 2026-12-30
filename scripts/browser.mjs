// Phần dùng chung của scripts/ui-check.mjs và scripts/perf-check.mjs: hai script tự mở một trình duyệt riêng với hồ sơ tạm.

// Chạy trước mọi script của trang: để lại `desk` ở globalThis.__desk. App gọi backend.open(desk) khi backend có hàm đó, mà bản mock không có.
// Đưa hàm vào qua Object.prototype, không import mock.js rồi gán: hai bên cùng chờ một file thì không biết bên nào chạy trước
export const DESK = `Object.defineProperty(Object.prototype,'open',{configurable:true,
  get(){return this.split&&this.livePort?d=>{globalThis.__desk=d}:undefined},
  set(value){Object.defineProperty(this,'open',{value,writable:true,configurable:true,enumerable:true})}});`;
