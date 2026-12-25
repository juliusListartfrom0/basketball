const mockGet = jest.fn();
const mockWhere = jest.fn();
const mockCollection = jest.fn();
const mockGetWXContext = jest.fn();

jest.mock("wx-server-sdk", () => ({
  init: jest.fn(),
  database: () => ({ collection: mockCollection }),
  getWXContext: mockGetWXContext
}), { virtual: true });

const { main } = require("../cloudfunctions/submitPlayerRating/index");

test("lists only the caller's ratings in the selected collection", async () => {
  const rating = { matchId: "match-1", playerId: "player-1", score: 8 };
  mockGetWXContext.mockReturnValue({ OPENID: "caller" });
  mockCollection.mockReturnValue({ where: mockWhere });
  mockWhere.mockReturnValue({ get: mockGet });
  mockGet.mockResolvedValue({ data: [rating] });

  const result = await main({ action: "listMine", matchId: "match-1", _envVersion: "develop", _openid: "someone-else" });

  expect(mockCollection).toHaveBeenCalledWith("dev_player_ratings");
  expect(mockWhere).toHaveBeenCalledWith({ matchId: "match-1", _openid: "caller" });
  expect(result).toEqual({ success: true, ratings: [rating] });
});
