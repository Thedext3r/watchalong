import assert from "node:assert/strict";
import { test } from "node:test";
import { expectedPosition, parseMediaUrl, parseYouTubeId } from "@watchalong/shared";
import { Room, RoomError } from "./room.js";

const video = (id: string) => ({ videoId: id, title: id, author: "", thumbnail: "" });
const mk = () => new Room({ id: "abc123", name: "Test", visibility: "public", passwordHash: null });

test("first member becomes host, later ones are viewers", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  assert.equal(a.role, "host");
  assert.equal(b.role, "viewer");
});

test("names are unique case-insensitively, but a returning client keeps theirs", () => {
  const r = mk();
  r.join("client-a-xxxxxxxxxx", "Alice", "s1");
  assert.throws(() => r.join("client-b-xxxxxxxxxx", "alice", "s2"), RoomError);
  const again = r.join("client-a-xxxxxxxxxx", "Alice", "s3");
  assert.equal(again.isNew, false);
});

test("host leaving promotes a mod before older viewers", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  r.join("client-b-xxxxxxxxxx", "Bob", "s2");
  const c = r.join("client-c-xxxxxxxxxx", "Cara", "s3").member;
  r.setRole(a.id, c.id, "mod");
  const { promoted } = r.remove(a.id);
  assert.equal(promoted?.name, "Cara");
  assert.equal(promoted?.role, "host");
});

test("locked controls block viewers but not staff", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  r.updateSettings(a.id, { controls: "staff" });
  assert.throws(() => r.load(b.id, video("aaaaaaaaaaa")), RoomError);
  r.load(a.id, video("aaaaaaaaaaa"));
  assert.equal(r.playbackView().video?.videoId, "aaaaaaaaaaa");
});

test("player playback controls (play, pause, seek, speed, captions) are host-only", () => {
  const r = mk();
  const host = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const mod = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  r.setRole(host.id, mod.id, "mod");
  r.updateSettings(host.id, { controls: "everyone" });
  r.load(host.id, video("aaaaaaaaaaa"));

  assert.throws(() => r.pause(mod.id, 10), RoomError);
  assert.throws(() => r.seek(mod.id, 20), RoomError);
  assert.throws(() => r.setRate(mod.id, 2), RoomError);
  assert.throws(() => r.setCaptions(mod.id, true), RoomError);

  r.setRate(host.id, 1.5);
  r.setCaptions(host.id, true);
  r.seek(host.id, 30);
  r.pause(host.id, 30);
  const pb = r.playbackView();
  assert.equal(pb.playbackRate, 1.5);
  assert.equal(pb.captions, true);
  assert.equal(pb.playing, false);
  assert.equal(pb.position, 30);
});

test("queue sorts by votes and advances once per ended loadId", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  r.load(a.id, video("current0000"));
  const q1 = r.enqueue(a.id, video("first000000"));
  const q2 = r.enqueue(a.id, video("second00000"));
  r.vote(b.id, q2.qid);
  assert.deepEqual(r.queueView().map((q) => q.qid), [q2.qid, q1.qid]);

  const loadId = r.playbackView().loadId;
  assert.equal(r.ended(a.id, loadId), true);
  assert.equal(r.ended(b.id, loadId), false, "duplicate end report is ignored");
  assert.equal(r.playbackView().video?.videoId, "second00000");
  assert.equal(r.queueView().length, 1);
});

test("kicked clients are banned from rejoining", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  r.kick(a.id, b.id);
  assert.throws(() => r.join("client-b-xxxxxxxxxx", "Bob", "s3"), /removed/);
});

test("viewers cannot kick, mods cannot kick the host", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  assert.throws(() => r.kick(b.id, a.id), RoomError);
  r.setRole(a.id, b.id, "mod");
  assert.throws(() => r.kick(b.id, a.id), RoomError);
});

test("expectedPosition advances only while playing", () => {
  const base = { video: video("x0000000000"), position: 10, updatedAt: 1000, loadId: 1 };
  assert.equal(expectedPosition({ ...base, playing: true }, 3000), 12);
  assert.equal(expectedPosition({ ...base, playing: false }, 3000), 10);
});

test("parseYouTubeId handles common URL shapes", () => {
  assert.equal(parseYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("https://youtube.com/live/dQw4w9WgXcQ?si=x"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("https://m.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("https://evil.com/watch?v=dQw4w9WgXcQ"), null);
});

test("replies quote the original and survive its deletion without leaking text", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  const orig = r.chat(a.id, "chat", "what a scene");
  const reply = r.chat(b.id, "chat", "right?!", orig.id);
  assert.deepEqual(reply.replyTo, { id: orig.id, memberId: a.id, name: "Alice", text: "what a scene" });
  assert.throws(() => r.deleteMessage(b.id, orig.id), RoomError, "viewers can't delete others' messages");
  assert.equal(r.deleteMessage(a.id, orig.id), true, "authors can delete their own");
  const snap = r.snapshot().messages;
  assert.equal(snap.find((m) => m.id === orig.id)?.text, "");
  assert.equal(snap.find((m) => m.id === reply.id)?.replyTo?.text, "");
});

test("chat moderators can delete and mute viewers, but not staff", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  const c = r.join("client-c-xxxxxxxxxx", "Cara", "s3").member;
  assert.throws(() => r.grant(b.id, c.id, { chatMod: true }), RoomError, "viewers can't grant");
  r.grant(a.id, b.id, { chatMod: true });
  const msg = r.chat(c.id, "chat", "spam");
  assert.equal(r.deleteMessage(b.id, msg.id), true);
  r.setChatMuted(b.id, c.id, true);
  assert.throws(() => r.chat(c.id, "chat", "more spam"), /muted/);
  assert.throws(() => r.setChatMuted(b.id, a.id, true), RoomError, "can't mute the host");
});

test("voice: only permitted members can unmute; granting Speaker lowers the hand", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  assert.deepEqual(r.joinVoice(a.id, "s1"), []);
  assert.deepEqual(r.joinVoice(b.id, "s2"), [a.id]);
  assert.equal(r.get(a.id)?.micMuted, false, "host can talk");
  assert.equal(r.get(b.id)?.micMuted, true, "viewer joins muted");
  assert.throws(() => r.setMicMuted(b.id, false), /Raise your hand/);
  r.setHand(b.id, true);
  assert.equal(r.get(b.id)?.handRaised, true);
  r.grant(a.id, b.id, { speaker: true });
  assert.equal(r.get(b.id)?.handRaised, false);
  r.setMicMuted(b.id, false);
  assert.equal(r.get(b.id)?.micMuted, false);
  r.grant(a.id, b.id, { speaker: false });
  assert.equal(r.get(b.id)?.micMuted, true, "revoking Speaker force-mutes");
  r.updateSettings(a.id, { voice: "everyone" });
  r.setMicMuted(b.id, false);
  assert.equal(r.get(b.id)?.micMuted, false, "open voice lets anyone talk");
  r.detach(b.id, "s2");
  assert.equal(r.get(b.id)?.inVoice, false, "closing the voice tab leaves voice");
});

test("live flag is set once per loaded video and resets on the next one", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  r.load(a.id, video("live0000000"));
  const loadId = r.playbackView().loadId;
  assert.equal(r.markLive(a.id, loadId - 1), false, "stale loadId ignored");
  assert.equal(r.markLive(a.id, loadId), true);
  assert.equal(r.markLive(a.id, loadId), false, "only reported once");
  assert.equal(r.playbackView().live, true);
  r.load(a.id, video("vod00000000"));
  assert.equal(r.playbackView().live, undefined, "new video starts unknown");
});

test("scheduled party: lobby until due, then late joiners land mid-video", () => {
  const at = Date.now() + 60_000;
  const r = new Room({ id: "sched1", name: "Premiere", visibility: "public", passwordHash: null, scheduledAt: at, scheduledVideo: video("premiere000") });
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  assert.equal(r.upcoming, true);
  assert.equal(r.isDue(at - 1), false);
  assert.throws(() => r.load(a.id, video("other000000")), /hasn't started/);
  r.enqueue(a.id, video("next0000000"));
  assert.equal(r.autostartIfIdle(), false, "queue doesn't autostart in the lobby");
  assert.equal(r.isDue(at + 30_000), true);
  r.start(null, at + 30_000); // scheduler ran 30s late
  const pb = r.playbackView();
  assert.equal(pb.video?.videoId, "premiere000");
  assert.equal(pb.updatedAt, at, "clock counts from the scheduled time");
  assert.equal(Math.round(expectedPosition(pb, at + 30_000)), 30);
  assert.throws(() => r.start(a.id), /already started/);
});

test("the creator always gets host, even after someone else got there first", () => {
  const r = new Room({ id: "owner1", name: "x", visibility: "private", passwordHash: null, ownerKey: "owner-key-xxxxxxxxxxx" });
  const early = r.join("client-early-xxxxxxx", "Early", "s1").member;
  assert.equal(early.role, "host", "stand-in host while the owner is away");
  const owner = r.join("owner-key-xxxxxxxxxxx", "Owner", "s2").member;
  assert.equal(owner.role, "host");
  assert.equal(r.get(early.id)?.role, "mod", "stand-in becomes a moderator");
});

test("host can start a scheduled party early; it then counts from now", () => {
  const r = new Room({ id: "early1", name: "x", visibility: "private", passwordHash: null, scheduledAt: Date.now() + 3600_000 });
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  assert.throws(() => r.start(b.id), /Only the host/);
  r.enqueue(a.id, video("queued00000"));
  r.start(a.id, 1000);
  assert.equal(r.upcoming, false);
  assert.equal(r.playbackView().video?.videoId, "queued00000", "falls back to the first queued video");
  assert.equal(r.playbackView().updatedAt, 1000);
});

test("records round-trip so a restarted server resumes a started party", () => {
  const r = new Room({ id: "rt1", name: "Round trip", visibility: "public", passwordHash: null, scheduledAt: 5000, scheduledVideo: video("rt000000000") });
  r.start(null, 6000);
  const back = Room.fromRecord(JSON.parse(JSON.stringify(r.record())));
  assert.equal(back.upcoming, false);
  assert.equal(back.playbackView().video?.videoId, "rt000000000");
  assert.equal(back.playbackView().updatedAt, 5000);
});

test("tapbacks: one per person, same toggles off, different replaces, cleared on delete", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  const b = r.join("client-b-xxxxxxxxxx", "Bob", "s2").member;
  const m = r.chat(a.id, "chat", "hello");
  assert.deepEqual(r.tapback(b.id, m.id, "❤️"), { "❤️": [b.id] });
  assert.deepEqual(r.tapback(a.id, m.id, "❤️"), { "❤️": [b.id, a.id] });
  assert.deepEqual(r.tapback(b.id, m.id, "😂"), { "❤️": [a.id], "😂": [b.id] }, "switching replaces");
  assert.deepEqual(r.tapback(b.id, m.id, "😂"), { "❤️": [a.id] }, "same again removes");
  r.deleteMessage(a.id, m.id);
  assert.equal(r.snapshot().messages.find((x) => x.id === m.id)?.reactions, undefined);
  assert.equal(r.tapback(b.id, m.id, "❤️"), null, "can't tapback a deleted message");
});

test("by default only the host and moderators can add or control videos", () => {
  const r = mk();
  const host = r.join("client-a-xxxxxxxxxx", "Host", "s1").member;
  const viewer = r.join("client-b-xxxxxxxxxx", "Viewer", "s2").member;
  assert.equal(r.settings().controls, "staff");
  assert.throws(() => r.load(viewer.id, video("aaaaaaaaaaa")), /locked/);
  assert.throws(() => r.enqueue(viewer.id, video("bbbbbbbbbbb")), /locked/);
  const q = r.enqueue(host.id, video("ccccccccccc"));
  r.vote(viewer.id, q.qid);
  assert.equal(r.queueView()[0].votes.length, 1, "viewers can still vote");
  r.setRole(host.id, viewer.id, "mod");
  r.load(viewer.id, video("ddddddddddd"));
  assert.equal(r.playbackView().video?.videoId, "ddddddddddd", "moderators can");
});

test("parseMediaUrl handles YouTube links and Twitch/Kick channels", () => {
  assert.deepEqual(parseMediaUrl("https://youtu.be/dQw4w9WgXcQ"), { provider: "youtube", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseMediaUrl("https://www.twitch.tv/Shroud"), { provider: "twitch", id: "shroud" });
  assert.deepEqual(parseMediaUrl("twitch.tv/shroud?sr=a"), { provider: "twitch", id: "shroud" });
  assert.deepEqual(parseMediaUrl("https://m.twitch.tv/shroud"), { provider: "twitch", id: "shroud" });
  assert.equal(parseMediaUrl("https://www.twitch.tv/videos/2283746512"), null, "Twitch past broadcasts aren't supported");
  assert.equal(parseMediaUrl("https://m.twitch.tv/shroud/video/2283746512"), null);
  assert.deepEqual(parseMediaUrl("https://kick.com/xQc"), { provider: "kick", id: "xqc" });
  assert.deepEqual(parseMediaUrl("https://player.kick.com/some-streamer"), { provider: "kick", id: "some-streamer" });
  assert.equal(parseMediaUrl("https://www.twitch.tv/directory"), null);
  assert.equal(parseMediaUrl("https://www.twitch.tv/shroud/clip/AbcDef"), null);
  assert.equal(parseMediaUrl("https://kick.com/browse"), null);
  assert.equal(parseMediaUrl("https://kick.com/video/0b1c2d3e"), null);
  assert.equal(parseMediaUrl("https://evil.com/shroud"), null);
  assert.deepEqual(parseMediaUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view?usp=sharing"), {
    provider: "gdrive",
    id: "1AbCdEfGhIjKlMnOpQrStUvWxYz12345",
  });
  assert.deepEqual(parseMediaUrl("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz12345"), {
    provider: "gdrive",
    id: "1AbCdEfGhIjKlMnOpQrStUvWxYz12345",
  });
  assert.equal(parseMediaUrl("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz12345"), null);
});

test("Twitch and Kick channels play as live from the start", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  r.load(a.id, { provider: "kick", videoId: "streamer", title: "streamer on Kick", author: "streamer", thumbnail: "", live: true });
  const pb = r.playbackView();
  assert.equal(pb.live, true);
  assert.equal(pb.video?.provider, "kick");
});

test("the same id on different platforms can both be queued", () => {
  const r = mk();
  const a = r.join("client-a-xxxxxxxxxx", "Alice", "s1").member;
  r.enqueue(a.id, { provider: "twitch", videoId: "streamer", title: "t", author: "", thumbnail: "", live: true });
  r.enqueue(a.id, { provider: "kick", videoId: "streamer", title: "k", author: "", thumbnail: "", live: true });
  assert.throws(() => r.enqueue(a.id, { provider: "kick", videoId: "streamer", title: "k", author: "", thumbnail: "" }), RoomError);
  r.enqueue(a.id, video("aaaaaaaaaaa"));
  r.skip(a.id);
  assert.equal(r.playbackView().video?.provider, "twitch");
  assert.equal(r.playbackView().live, true);
  r.skip(a.id);
  r.skip(a.id);
  assert.equal(r.playbackView().video?.provider, undefined, "YouTube stays provider-less for older clients");
  assert.equal(r.playbackView().live, undefined);
});

// ---------- restoring a room after a server restart ----------

const HOST_KEY = "client-host-xxxxxxxx";
const GUEST_KEY = "client-guest-xxxxxxx";

test("a guest who restores first holds host until the creator returns, then is a viewer again", async () => {
  const { keyHash } = await import("./util.js");
  const before = new Room({ id: "rst001", name: "Party", visibility: "private", passwordHash: null, ownerKey: HOST_KEY });
  const owner = before.settings().owner;
  assert.equal(owner, keyHash(HOST_KEY));
  assert.ok(owner && !owner.includes(HOST_KEY), "the owner fingerprint never reveals the key");

  // New server: the guest restores it, knowing only the fingerprint.
  const r = new Room({ id: "rst001", name: "Party", visibility: "private", passwordHash: null, ownerHash: owner });
  const guest = r.join(GUEST_KEY, "Kk", "s1").member;
  r.restoreState({ video: video("dQw4w9WgXcQ"), playing: true, position: 42, live: false, queue: [video("jNQXAC9IVRw")] }, guest, "viewer");
  assert.equal(guest.role, "host", "someone must hold the remote meanwhile");
  assert.equal(r.playbackView().video?.videoId, "dQw4w9WgXcQ");
  assert.ok(Math.abs(expectedPosition(r.playbackView(), Date.now()) - 42) < 1);
  assert.equal(r.queueView().length, 1);

  const host = r.join(HOST_KEY, "Andre", "s2").member;
  assert.equal(host.role, "host");
  assert.equal(guest.role, "viewer");
});

test("in a restored room with no owner on record, the former host takes host back", () => {
  const r = new Room({ id: "rst002", name: "Party", visibility: "public", passwordHash: null });
  const guest = r.join(GUEST_KEY, "Kk", "s1").member;
  r.restoreState({ video: null, playing: false, position: 0, live: false, queue: [] }, guest, "mod");
  const host = r.join(HOST_KEY, "Andre", "s2").member;
  assert.equal(host.role, "viewer");
  assert.equal(r.returnHostAfterRestore(host), true);
  assert.equal(host.role, "host");
  assert.equal(guest.role, "mod", "the stand-in gets their old role back");
  // Only once: nobody else can claim it afterwards.
  const other = r.join("client-other-xxxxxxx", "Zed", "s3").member;
  assert.equal(r.returnHostAfterRestore(other), false);
});

test("restore rebuilds videos server-side and rejects forged ones", async () => {
  const { rebuildVideo } = await import("./restore.js");
  const yt = rebuildVideo({ videoId: "dQw4w9WgXcQ", title: "Rick", author: "RA" });
  assert.equal(yt?.thumbnail, "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  assert.equal(rebuildVideo({ videoId: "bad id/../x", title: "x", author: "" }), null);
  assert.equal(rebuildVideo({ provider: "twitch", videoId: "videos", title: "x", author: "" }), null, "reserved Twitch path");
  assert.equal(rebuildVideo({ provider: "kick", videoId: "xqc", title: "xqc", author: "" })?.live, true);
});
