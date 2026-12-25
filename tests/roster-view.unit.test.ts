import { groupDates, playerView } from "../miniprogram/pages/results/view";
import { previewAvatar } from "../miniprogram/pages/results/avatar";

const base = { id: "1", nickname: "球员", position: "SF", avatar: "" };

test("keeps winners attached to their own game and shows an initial for missing images", () => {
  const game = { id: "a", date: "2026-07-04", homeName: "A", awayName: "B", scoreHome: 90, scoreAway: 91 };
  const groups = groupDates([game, { ...game, id: "b", mvp: base }]);
  expect(groups[0].matches[0].mvp).toBeUndefined();
  expect(groups[0].matches[1]).toMatchObject({ id: "b", mvp: base, mvpInitial: "球" });
});

test("renders a year without an invented birthday, and keeps missing units blank", () => {
  const p = playerView({ ...base, weight: 76.9, birthYear: 1992, isMvp: true });
  expect(p.positionLabel).toBe("小前锋");
  expect(p.isMvp).toBe(true);
  expect(p.metrics).toEqual([
    { label: "身高", value: "—", unit: "" },
    { label: "体重", value: 76.9, unit: "kg" },
    { label: "出生年份", value: 1992, unit: "年生" }
  ]);
  expect(playerView({ ...base, age: 31 }).metrics[2]).toMatchObject({ value: 31, unit: "岁" });
});

describe("avatar preview", () => {
  const original = (global as any).wx;
  const event = (src: string) => ({ currentTarget: { dataset: { src } } });
  const previewImage = jest.fn();
  const showToast = jest.fn();
  const downloadFile = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    (global as any).wx = { previewImage, showToast, cloud: { downloadFile } };
  });
  afterEach(() => { (global as any).wx = original; });

  test("previews the selected image with the WeChat save menu, not the placeholder", async () => {
    await previewAvatar(event(""));
    expect(previewImage).not.toHaveBeenCalled();
    const url = "https://example.com/avatar.jpg";
    await previewAvatar(event(url));
    expect(previewImage).toHaveBeenCalledWith(expect.objectContaining({ urls: [url], current: url, showmenu: true }));
    expect(downloadFile).not.toHaveBeenCalled();
    previewImage.mock.calls[0][0].fail();
    expect(showToast).toHaveBeenCalled();
  });

  test("handles cloud file IDs and reports a failed download", async () => {
    downloadFile.mockResolvedValueOnce({ tempFilePath: "wxfile://image" }).mockRejectedValueOnce(new Error("expired"));
    await previewAvatar(event("cloud://env/image"));
    expect(previewImage).toHaveBeenCalledWith(expect.objectContaining({ current: "wxfile://image", showmenu: true }));
    await previewAvatar(event("cloud://env/image"));
    expect(previewImage).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
