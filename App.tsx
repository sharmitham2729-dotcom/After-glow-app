import React, { useEffect, useState, useRef, useCallback } from "react";
import {
  Alert,
  AppState,
  Image,
  Modal,
  ScrollView,
  StatusBar,
  Text,
  View,
  ActivityIndicator,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Session } from "@supabase/supabase-js";
import NetInfo from "@react-native-community/netinfo";
import * as Clipboard from "expo-clipboard";
import * as FS from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import { configured, supabase, Memory } from "./src/backend";
import {
  enqueue,
  saveJournal,
  Pending,
  queueFor,
  retryAll,
  resumeSync,
  stopSync,
  sync,
} from "./src/queue";
import { Camera } from "./src/Camera";
import { Capture, Editor, Video } from "./src/Editor";
import {
  Journal,
  JournalCard,
  JournalFields,
  emptyJournal,
} from "./src/Journal";
import { Button, Field, Label, s, colors } from "./src/ui";

const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : String((e as { message?: string })?.message ?? e);
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.screen}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.ink} />
        <Root />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
function Root() {
  const [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (alive) {
          if (error) setError(error.message);
          setSession(data.session);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setError(message(e));
          setLoading(false);
        }
      });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      if (alive) setSession(s);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);
  if (!configured)
    return (
      <ScrollView contentContainerStyle={s.content}>
        <Label>Afterglow</Label>
        <Text style={s.heading}>Your camera is almost ready.</Text>
        <Text style={s.sub}>
          Add your Supabase project URL and publishable key to .env, run the
          database migration, then restart the development build. See README.md
          for the setup steps.
        </Text>
        <Text style={s.sub}>
          This build uses real accounts and private storage. No sample gallery
          or fake login is enabled.
        </Text>
      </ScrollView>
    );
  if (loading) return <ActivityIndicator color={colors.amber} />;
  return session ? (
    <Home key={session.user.id} session={session} />
  ) : (
    <Auth initialError={error} />
  );
}
function Auth({ initialError }: { initialError: string }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(initialError);
  async function submit(create: boolean) {
    setBusy(true);
    setError("");
    try {
      if (!email.trim() || password.length < 8)
        throw new Error(
          "Enter your email and a password of at least 8 characters.",
        );
      const { data, error } = create
        ? await supabase.auth.signUp({ email: email.trim(), password })
        : await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
      if (error) throw error;
      if (create && !data.session)
        Alert.alert(
          "Check your email",
          "Confirm your email, then come back and sign in here.",
        );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      contentContainerStyle={[s.content, { paddingTop: 60 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Label>35 mm feelings / made for two</Label>
      <Text style={[s.heading, { fontSize: 48 }]}>Afterglow.</Text>
      <Text style={s.sub}>
        Little moments. A softer lens. One private place for you and your
        favourite person.
      </Text>
      <View style={s.card}>
        <Field
          value={email}
          onChangeText={setEmail}
          placeholder="Email address"
        />
        <Field
          value={password}
          onChangeText={setPassword}
          placeholder="Password · 8+ characters"
          secureTextEntry
        />
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button
          title={busy ? "Please wait…" : "Sign in"}
          accent
          disabled={busy}
          onPress={() => submit(false)}
        />
        <Button
          title="Create my own account"
          disabled={busy}
          onPress={() => submit(true)}
        />
      </View>
      <Text style={s.sub}>
        Use separate accounts. Link them with an invitation after signing in.
      </Text>
    </ScrollView>
  );
}
type Display = {
  id: string;
  uri?: string;
  row?: Memory;
  local?: Pending;
  kind: "photo" | "video";
  label: string;
};
function Home({ session }: { session: Session }) {
  const uid = session.user.id;
  const [tab, setTab] = useState<
    "Camera" | "My Photos" | "Our Memories" | "Together"
  >("Camera");
  const [capture, setCapture] = useState<Capture | null>(null);
  const [gallery, setGallery] = useState<string | null>(null),
    [members, setMembers] = useState(0),
    [rows, setRows] = useState<Memory[]>([]),
    [pending, setPending] = useState<Pending[]>([]),
    [urls, setUrls] = useState<Record<string, string>>({});
  const [online, setOnline] = useState(true),
    [error, setError] = useState(""),
    [invite, setInvite] = useState(""),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<Display | null>(null);
  const mounted = useRef(true),
    refreshing = useRef(false);
  const reloadLocal = useCallback(async () => {
    const a = await queueFor(uid);
    if (mounted.current) setPending(a);
  }, [uid]);
  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      await reloadLocal();
      const { data: g, error: ge } = await supabase.rpc("my_gallery");
      if (ge) throw ge;
      const { data: m, error: me } = await supabase
        .from("memberships")
        .select("user_id");
      if (me) throw me;
      const { data, error } = await supabase
        .from("media")
        .select("*")
        .eq("status", "ready")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const list = data as Memory[];
      const photos = list.filter((x) => x.kind === "photo");
      const signed = photos.length
        ? await supabase.storage.from("memories").createSignedUrls(
            photos.map((x) => x.path),
            300,
          )
        : null;
      if (signed?.error) throw signed.error;
      const map: Record<string, string> = {};
      for (const entry of signed?.data ?? [])
        if (entry.path && entry.signedUrl) map[entry.path] = entry.signedUrl;
      if (mounted.current) {
        setGallery(g);
        setMembers(m?.length ?? 0);
        setRows(list);
        setUrls(map);
        setError("");
      }
    } catch (e) {
      if (mounted.current) setError(message(e));
    } finally {
      refreshing.current = false;
    }
  }, [uid, reloadLocal]);
  useEffect(() => {
    mounted.current = true;
    resumeSync();
    void refresh();
    const tick = async () => {
      if (AppState.currentState !== "active") return;
      try {
        const net = await NetInfo.fetch();
        if (net.isConnected && net.isInternetReachable !== false) {
          await sync(uid, () => {
            void reloadLocal().catch((e) => {
              if (mounted.current) setError(message(e));
            });
          });
          await refresh();
        }
      } catch (e) {
        if (mounted.current) setError(message(e));
      }
    };
    const unsubscribe = NetInfo.addEventListener((n) => {
      const connected = !!n.isConnected && n.isInternetReachable !== false;
      setOnline(connected);
      if (connected) void tick();
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void tick();
    });
    const timer = setInterval(() => void tick(), 15000);
    return () => {
      mounted.current = false;
      unsubscribe();
      app.remove();
      clearInterval(timer);
      void stopSync().catch(() => {});
    };
  }, [uid, refresh, reloadLocal]);
  async function act(f: () => Promise<void>) {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      Alert.alert("Afterglow", message(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const waiting = pending.filter((x) => x.state !== "done");
  const cloud = rows.filter((x) =>
    tab === "My Photos"
      ? x.owner_id === uid
      : x.visibility === "shared" && x.gallery_id === gallery,
  );
  const display: Display[] = cloud.map((row) => ({
    id: row.id,
    row,
    local: pending.find((x) => x.id === row.id),
    uri: pending.find((x) => x.id === row.id)?.uri || urls[row.path],
    kind: row.kind,
    label: row.owner_id === uid ? "You" : "Your person",
  }));
  for (const local of pending.filter(
    (x) =>
      !!x.uri &&
      (tab === "My Photos" ||
        (x.visibility === "shared" && x.gallery === gallery)),
  ))
    if (!display.some((x) => x.id === local.id))
      display.unshift({
        id: local.id,
        local,
        uri: local.uri,
        kind: local.kind,
        label: local.state === "done" ? "On this device" : "Waiting to sync",
      });
  return (
    <View style={s.screen}>
      <View style={{ paddingHorizontal: 20, paddingVertical: 8 }}>
        <Text style={s.sub}>
          {online ? "● Online" : "○ Offline"} ·{" "}
          {waiting.length
            ? waiting.length + " waiting to upload"
            : error
              ? "Sync needs attention"
              : "Memories up to date"}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        {capture ? (
          <Editor
            capture={capture}
            gallery={gallery}
            onClose={() => setCapture(null)}
            onSave={async (uri, visibility, journal) => {
              await enqueue(
                uid,
                uri,
                capture.kind,
                visibility,
                gallery,
                journal,
              );
              await reloadLocal();
              if (online)
                void sync(
                  uid,
                  () => void reloadLocal().catch((e) => setError(message(e))),
                ).catch((e) => setError(message(e)));
              Alert.alert(
                "Memory saved",
                "Stored on this device. Cloud sync will retry automatically while the app is open.",
              );
            }}
          />
        ) : tab === "Camera" ? (
          <Camera onCapture={setCapture} />
        ) : tab === "Together" ? (
          <ScrollView
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
          >
            <Label>Your private circle</Label>
            <Text style={s.heading}>Just the two of you.</Text>
            <Text style={s.sub}>{session.user.email}</Text>
            <View style={s.card}>
              <Text style={s.sub}>
                {gallery
                  ? members + " / 2 people linked"
                  : "No shared gallery linked yet."}
              </Text>
              {!gallery && (
                <>
                  <Button
                    title="Create our private gallery"
                    accent
                    disabled={busy}
                    onPress={() =>
                      act(async () => {
                        const { error } = await supabase.rpc("create_gallery");
                        if (error) throw error;
                        await refresh();
                      })
                    }
                  />
                  <Text style={s.sub}>
                    Or enter the invitation from your person. Join before
                    creating a gallery: each account can belong to only one.
                  </Text>
                  <Field
                    value={code}
                    onChangeText={setCode}
                    placeholder="Invitation code"
                  />
                  <Button
                    title="Join with invitation"
                    disabled={busy || !code.trim()}
                    onPress={() =>
                      act(async () => {
                        const { error } = await supabase.rpc("join_gallery", {
                          invitation: code,
                        });
                        if (error) throw error;
                        setCode("");
                        await refresh();
                      })
                    }
                  />
                </>
              )}
              {gallery && members < 2 && (
                <Button
                  title="Generate invitation"
                  disabled={busy}
                  onPress={() =>
                    act(async () => {
                      const { data, error } =
                        await supabase.rpc("create_invite");
                      if (error) throw error;
                      setInvite(data);
                    })
                  }
                />
              )}
              {!!invite && members < 2 && (
                <>
                  <Text selectable style={s.sub}>
                    {invite}
                  </Text>
                  <Text style={s.sub}>
                    One use · expires in 7 days. A new code replaces the old
                    one. Share only with your person.
                  </Text>
                  <Button
                    title="Copy invitation"
                    onPress={() => void Clipboard.setStringAsync(invite)}
                  />
                </>
              )}
            </View>
            <Text style={s.sub}>
              My Photos shows everything you took, including shared memories.
              Private captures stay visible only to you. Our Memories contains
              only captures you chose to share.
            </Text>
            <Button
              title="Retry waiting uploads"
              disabled={busy}
              onPress={() =>
                act(async () => {
                  await retryAll(uid);
                  await sync(uid, () => void reloadLocal());
                  await refresh();
                })
              }
            />
            {waiting.map((p) => (
              <View key={p.id} style={s.card}>
                <Text style={s.sub}>
                  {p.kind} · {p.attempts} retries
                </Text>
                <Text style={s.error}>{p.error ?? "Waiting for upload"}</Text>
              </View>
            ))}
            <Button
              title={busy ? "Please wait…" : "Sign out"}
              disabled={busy}
              onPress={() =>
                act(async () => {
                  await stopSync();
                  const { error } = await supabase.auth.signOut({
                    scope: "local",
                  });
                  if (error) {
                    resumeSync();
                    throw error;
                  }
                })
              }
            />
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={s.content}>
            <Label>
              {tab === "My Photos"
                ? "Your personal contact sheet"
                : "One gallery / two perspectives"}
            </Label>
            <Text style={s.heading}>{tab}</Text>
            {!!error && <Text style={s.error}>{error}</Text>}
            <Button
              title="Refresh & sync"
              onPress={() =>
                act(async () => {
                  await retryAll(uid);
                  await sync(uid, () => void reloadLocal());
                  await refresh();
                })
              }
              disabled={busy}
            />
            {!display.length && (
              <View style={s.card}>
                <Text style={s.sub}>
                  {tab === "Our Memories" && !gallery
                    ? "Open Together to create or join your private gallery."
                    : "Your next favourite memory starts with the camera."}
                </Text>
              </View>
            )}
            <Text style={s.sub}>
              Latest 200 cloud memories · your local captures are retained on
              this device.
            </Text>
            {display.map((item) => (
              <View key={item.id} style={s.card}>
                {item.kind === "photo" && item.uri ? (
                  <Image
                    source={{ uri: item.uri }}
                    style={{ height: 240, width: "100%" }}
                    resizeMode="cover"
                  />
                ) : (
                  <Text
                    style={[s.heading, { padding: 30, textAlign: "center" }]}
                  >
                    ▷ Video
                  </Text>
                )}
                <Text style={s.sub}>
                  {item.label} ·{" "}
                  {item.local?.visibility ?? item.row?.visibility}
                </Text>
                <JournalCard value={item.local?.journal ?? item.row?.journal} />
                <Button title="Open memory" onPress={() => setSelected(item)} />
              </View>
            ))}
          </ScrollView>
        )}
      </View>
      {!capture && (
        <View style={s.nav}>
          {(["Camera", "My Photos", "Our Memories", "Together"] as const).map(
            (t) => (
              <Text
                accessibilityRole="button"
                accessibilityState={{ selected: t === tab }}
                onPress={() => setTab(t)}
                key={t}
                style={{
                  color: t === tab ? colors.amber : colors.muted,
                  fontSize: 12,
                  paddingVertical: 10,
                }}
              >
                {t}
              </Text>
            ),
          )}
        </View>
      )}
      <Modal
        visible={!!selected}
        onRequestClose={() => setSelected(null)}
        animationType="slide"
      >
        {selected && (
          <SafeAreaView style={s.screen}>
            <Viewer
              item={selected}
              canEditJournal={
                (selected.row?.owner_id ?? selected.local?.owner) === uid
              }
              onJournalSave={async (journal) => {
                await saveJournal(
                  uid,
                  selected.id,
                  journal,
                  selected.row
                    ? {
                        kind: selected.kind,
                        visibility: selected.row.visibility,
                        gallery: selected.row.gallery_id,
                      }
                    : undefined,
                );
                setSelected({
                  ...selected,
                  local: selected.local
                    ? { ...selected.local, journal }
                    : undefined,
                  row: selected.row ? { ...selected.row, journal } : undefined,
                });
                await reloadLocal();
                if (online)
                  void sync(uid, () => void reloadLocal()).then(refresh);
              }}
              onClose={() => setSelected(null)}
              onEdit={(c) => {
                setSelected(null);
                setCapture(c);
              }}
            />
          </SafeAreaView>
        )}
      </Modal>
    </View>
  );
}
function Viewer({
  canEditJournal,
  onJournalSave,
  item,
  onClose,
  onEdit,
}: {
  item: Display;
  canEditJournal: boolean;
  onJournalSave: (journal: Journal) => Promise<void>;
  onClose: () => void;
  onEdit: (c: Capture) => void;
}) {
  const [editingJournal, setEditingJournal] = useState(false);
  const [journal, setJournal] = useState<Journal>(
    item.local?.journal ?? item.row?.journal ?? emptyJournal(),
  );
  const [uri, setUri] = useState(item.uri),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (item.row && !item.uri?.startsWith("file:"))
      supabase.storage
        .from("memories")
        .createSignedUrl(item.row.path, 300)
        .then(({ data, error }) => {
          if (active) {
            if (error) setError(error.message);
            else setUri(data?.signedUrl);
          }
        });
    return () => {
      active = false;
    };
  }, [item]);
  async function save() {
    setBusy(true);
    try {
      if (!uri) throw new Error("Media is not available yet.");
      const p = await MediaLibrary.requestPermissionsAsync(true);
      if (!p.granted) throw new Error("Allow saving to your device gallery.");
      const path = uri.startsWith("file:")
        ? uri
        : (
            await FS.downloadAsync(
              uri,
              FS.cacheDirectory +
                item.id +
                (item.kind === "photo" ? ".jpg" : ".mp4"),
            )
          ).uri;
      await MediaLibrary.saveToLibraryAsync(path);
      Alert.alert("Saved", "Added to your device gallery.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function editCopy() {
    setBusy(true);
    try {
      if (!uri) throw new Error("Media is not available yet.");
      const path = uri.startsWith("file:")
        ? uri
        : (
            await FS.downloadAsync(
              uri,
              FS.cacheDirectory +
                "edit-" +
                item.id +
                (item.kind === "photo" ? ".jpg" : ".mp4"),
            )
          ).uri;
      onEdit({ uri: path, kind: item.kind });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.heading}>A moment, kept.</Text>
      {!!error && <Text style={s.error}>{error}</Text>}
      {uri ? (
        item.kind === "photo" ? (
          <Image source={{ uri }} style={s.photo} resizeMode="contain" />
        ) : (
          <Video uri={uri} />
        )
      ) : (
        <ActivityIndicator color={colors.amber} />
      )}
      {editingJournal ? (
        <>
          <JournalFields value={journal} onChange={setJournal} />
          <Button
            title="Save journal"
            accent
            disabled={busy}
            onPress={() => {
              setBusy(true);
              void onJournalSave(journal)
                .then(() => setEditingJournal(false))
                .catch((e) => setError(message(e)))
                .finally(() => setBusy(false));
            }}
          />
          <Button
            title="Cancel journal changes"
            onPress={() => {
              setJournal(
                item.local?.journal ?? item.row?.journal ?? emptyJournal(),
              );
              setEditingJournal(false);
            }}
          />
        </>
      ) : (
        <>
          <JournalCard value={item.local?.journal ?? item.row?.journal} />
          {canEditJournal && (
            <Button
              title="Write / edit my journal"
              onPress={() => setEditingJournal(true)}
            />
          )}
        </>
      )}
      <Button title="Edit a copy" onPress={editCopy} disabled={!uri || busy} />
      <Button
        title="Save to device gallery"
        onPress={save}
        disabled={!uri || busy}
      />
      <Button title="Close" onPress={onClose} />
    </ScrollView>
  );
}