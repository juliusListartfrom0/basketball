/// <reference path="../typings/index.d.ts" />

App({
  onLaunch(): void {
    wx.cloud.init({ env: "solid-cheetah-d4gd0htbf575634f8", traceUser: false });
  }
});
