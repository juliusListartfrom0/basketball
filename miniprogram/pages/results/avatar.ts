export async function previewAvatar(e: { currentTarget: { dataset: { src?: string } } }) {
  const src = e.currentTarget.dataset.src;
  if (!src) return;
  const fail = () => wx.showToast({ title: "头像预览失败，请刷新后重试", icon: "none" });
  try {
    const url = src.startsWith("cloud://")
      ? (await wx.cloud.downloadFile({ fileID: src })).tempFilePath
      : src;
    if (!url) return fail();
    wx.previewImage({ current: url, urls: [url], showmenu: true, fail });
  } catch {
    fail();
  }
}
