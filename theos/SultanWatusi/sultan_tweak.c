/* ============================================================================
   Sultan Watusi - native hook layer for WhatsApp  (net.whatsapp.WhatsApp)
   Version 1.0.0 - the Theos/native counterpart of the sultan script source.

   What it is
     The same feature list the "sultan" source ships to jinsb, moved out of the
     script layer and into a dylib. Every switch installs a hook on the app's
     own method and either drops the call, answers it with the value that means
     "no", or lets the original run untouched. No call is redirected that is not
     listed in the table at the bottom, and a class this build does not have is
     counted and named, never assumed.

   How the hooks are installed
     Runtime only: objc_getClass + class_getInstanceMethod +
     method_setImplementation. No substrate, no Logos, nothing else to link.
     A class or selector the build does not have is skipped and reported - the
     same question the script layer asks before it hooks.

   Where the switches live
     /var/mobile/Library/Preferences/com.sultan.watusi.plist
     (rootless: /var/jb/var/mobile/... , sandboxed: <home>/Library/Preferences)
     The file is re-read every three seconds, so a change made in Filza or in
     the Settings pane takes hold on the next check - no respring to switch a
     feature off. "enabled" is the master switch and stays off until the file
     says otherwise.

   This file carries no SDK headers on purpose: it is built twice, once by
   Theos (SULTAN_THEOS is defined there) and once by a plain clang/zig
   invocation against the runtime stubs, and both must behave the same.
   ========================================================================= */

#ifdef SULTAN_THEOS
#  import <objc/runtime.h>
#  import <objc/message.h>
#  include <stdio.h>
#  include <stdlib.h>
#  include <string.h>
#  include <stdarg.h>
typedef id SID; typedef SEL SSEL; typedef Class SCLS; typedef IMP SIMP; typedef BOOL SBOOL;
#else
#  include <stdarg.h>
typedef signed char SBOOL;
typedef void *SID; typedef void *SSEL; typedef void *SCLS; typedef void (*SIMP)(void);

extern SCLS objc_getClass(const char *);
extern SSEL sel_registerName(const char *);
extern const char *object_getClassName(SID);
extern void *class_getInstanceMethod(SCLS, SSEL);
extern void *class_getClassMethod(SCLS, SSEL);
extern SIMP method_getImplementation(void *);
extern SIMP method_setImplementation(void *, SIMP);
extern void objc_msgSend(void);
extern int snprintf(char *, unsigned long, const char *, ...);
extern int vsnprintf(char *, unsigned long, const char *, va_list);
extern int strcmp(const char *, const char *);
extern char *strstr(const char *, const char *);
extern unsigned long strlen(const char *);
extern void *memcpy(void *, const void *, unsigned long);
extern char *getenv(const char *);
extern void *fopen(const char *, const char *);
extern int fclose(void *);
extern int fputs(const char *, void *);
extern int fflush(void *);
extern void *stderr;
extern SID (*NSClassFromString_)(SID);

extern SCLS objc_allocateClassPair(SCLS, const char *, unsigned long);
extern void objc_registerClassPair(SCLS);
extern SBOOL class_addMethod(SCLS, SSEL, SIMP, const char *);
#endif


/* ----------------------------------------------------------------------------
   Geometry: four doubles, the shape the system's rect has, so a value handed
   to setFrame: or taken from convertRect:fromView: is the same eight words the
   app expects. Declared here so no SDK is needed.
   ------------------------------------------------------------------------- */
typedef struct { double x, y, w, h; } SRECT;

/* ============================================================================
   1. runtime plumbing
   ========================================================================= */

static SSEL sel_of(const char *name) { return (SSEL)sel_registerName(name); }
static SCLS cls_of(const char *name) { return (SCLS)objc_getClass(name); }

static SID msg_obj(SID o, const char *s) {
  return ((SID (*)(SID, SSEL))objc_msgSend)(o, sel_of(s));
}
static SID msg_obj1(SID o, const char *s, SID a) {
  return ((SID (*)(SID, SSEL, SID))objc_msgSend)(o, sel_of(s), a);
}
static SID cls_obj(SCLS c, const char *s) {
  return ((SID (*)(SCLS, SSEL))objc_msgSend)(c, sel_of(s));
}
static SID cls_obj1(SCLS c, const char *s, SID a) {
  return ((SID (*)(SCLS, SSEL, SID))objc_msgSend)(c, sel_of(s), a);
}
static SID cls_obj_str(SCLS c, const char *s, const char *utf8) {
  return ((SID (*)(SCLS, SSEL, const char *))objc_msgSend)(c, sel_of(s), utf8);
}
static SBOOL msg_bool(SID o, const char *s) {
  return ((SBOOL (*)(SID, SSEL))objc_msgSend)(o, sel_of(s));
}
static long msg_long(SID o, const char *s) {
  return ((long (*)(SID, SSEL))objc_msgSend)(o, sel_of(s));
}
static SRECT msg_rect(SID o, const char *s) {
  return ((SRECT (*)(SID, SSEL))objc_msgSend)(o, sel_of(s));
}
static SRECT msg_rect_rect_obj(SID o, const char *s, SRECT r, SID v) {
  return ((SRECT (*)(SID, SSEL, SRECT, SID))objc_msgSend)(o, sel_of(s), r, v);
}
static void msg_void_obj(SID o, const char *s, SID a) {
  ((void (*)(SID, SSEL, SID))objc_msgSend)(o, sel_of(s), a);
}
static void msg_void_bool(SID o, const char *s, SBOOL a) {
  ((void (*)(SID, SSEL, SBOOL))objc_msgSend)(o, sel_of(s), a);
}
static void msg_void_long(SID o, const char *s, long a) {
  ((void (*)(SID, SSEL, long))objc_msgSend)(o, sel_of(s), a);
}
static void msg_void_dbl(SID o, const char *s, double a) {
  ((void (*)(SID, SSEL, double))objc_msgSend)(o, sel_of(s), a);
}
static void msg_void_rect(SID o, const char *s, SRECT r) {
  ((void (*)(SID, SSEL, SRECT))objc_msgSend)(o, sel_of(s), r);
}
static SBOOL responds(SID o, const char *s) {
  if (!o) return 0;
  return ((SBOOL (*)(SID, SSEL, SSEL))objc_msgSend)(o, sel_of("respondsToSelector:"), sel_of(s));
}
static const char *cstr(SID s) {
  if (!s) return 0;
  return ((const char *(*)(SID, SSEL))objc_msgSend)(s, sel_of("UTF8String"));
}

/* ============================================================================
   2. logging
   One line per event, short, meant to be read off the device log. Nothing is
   written to disk: the log is the app's own stderr.
   ========================================================================= */

static void slog(const char *fmt, ...) {
  char line[260];
  va_list ap;
  int n;
  va_start(ap, fmt);
  n = vsnprintf(line, sizeof(line) - 2, fmt, ap);
  va_end(ap);
  if (n < 0) return;
  if (n > (int)sizeof(line) - 3) n = (int)sizeof(line) - 3;
  line[n] = '\n';
  line[n + 1] = 0;
  fputs("[sultan] ", stderr);
  fputs(line, stderr);
  fflush(stderr);
}

/* ============================================================================
   3. settings
   ========================================================================= */

enum {
  F_ENABLED = 0,
  F_NO_READ, F_NO_DELIVERY, F_NO_PLAYED, F_NO_STATUS_VIEW, F_NO_PRESENCE, F_NO_TYPING,
  F_ANTI_REVOKE, F_TRASH_MARK, F_KEEP_EPHEMERAL,
  F_HD_ALWAYS, F_VIEW_ONCE, F_HIDE_STATUS_ADS, F_BLOCK_CALLS, F_CHATBAR,
  F_HIDE_FORWARDED, F_HIDE_EDITED, F_UNLIMITED_FORWARD,
  F_COUNT
};

static const char *PREFS_KEY[F_COUNT] = {
  "enabled",
  "no_read_receipts", "no_delivery_receipts", "no_played_receipts", "no_status_view",
  "no_presence", "no_typing",
  "anti_revoke", "trash_mark", "keep_ephemeral",
  "hd_always", "view_once_reopen", "hide_status_ads", "block_calls", "chatbar_status",
  "hide_forwarded", "hide_edited", "unlimited_forward"
};

static unsigned char FLAG[F_COUNT];
static unsigned char FLAG_LAST[F_COUNT];
static char PREFS_FOUND[384];
static int  PREFS_OK = 0;

#define ON(i) (FLAG[F_ENABLED] && FLAG[i])

/* The first path that opens wins. Rootless, then rootful, then the app's own
   container - so a sandboxed test still finds its switches. */
static const char *prefs_path(void) {
  static const char *cands[] = {
    "/var/jb/var/mobile/Library/Preferences/com.sultan.watusi.plist",
    "/var/mobile/Library/Preferences/com.sultan.watusi.plist",
    0
  };
  int i;
  if (PREFS_OK) return PREFS_FOUND;
#ifdef SULTAN_STANDALONE
  {
    /* Injected into the app bundle (no jailbreak): the app's own Documents
       folder is the one place a sideloaded build can read without any
       entitlement, and it shows up in the Files app as WhatsApp's folder. */
    const char *h = getenv("HOME");
    if (h) {
      char doci[384];
      snprintf(doci, sizeof(doci), "%s/Documents/sultan.plist", h);
      {
        void *f = fopen(doci, "rb");
        if (f) {
          unsigned long n;
          fclose(f);
          n = strlen(doci);
          if (n >= sizeof(PREFS_FOUND)) n = sizeof(PREFS_FOUND) - 1;
          memcpy(PREFS_FOUND, doci, n);
          PREFS_FOUND[n] = 0;
          PREFS_OK = 1;
          return PREFS_FOUND;
        }
      }
    }
  }
#endif
  for (i = 0; cands[i]; i++) {
    void *f = fopen(cands[i], "rb");
    if (f) {
      unsigned long n = strlen(cands[i]);
      fclose(f);
      if (n >= sizeof(PREFS_FOUND)) n = sizeof(PREFS_FOUND) - 1;
      memcpy(PREFS_FOUND, cands[i], n);
      PREFS_FOUND[n] = 0;
      PREFS_OK = 1;
      return PREFS_FOUND;
    }
  }
  {
    const char *home = getenv("HOME");
    if (home) {
      char buf[384];
      snprintf(buf, sizeof(buf), "%s/Library/Preferences/com.sultan.watusi.plist", home);
      {
        void *f = fopen(buf, "rb");
        if (f) {
          unsigned long n;
          fclose(f);
          n = strlen(buf);
          if (n >= sizeof(PREFS_FOUND)) n = sizeof(PREFS_FOUND) - 1;
          memcpy(PREFS_FOUND, buf, n);
          PREFS_FOUND[n] = 0;
          PREFS_OK = 1;
          return PREFS_FOUND;
        }
      }
    }
  }
  return 0;
}

/* Reads the plist into FLAG. A key that is not in the file keeps its default:
   every feature is on, the master switch is off. */
static void load_prefs(void) {
  const char *path = prefs_path();
  SCLS dictcls;
  SID dict;
  int i;
  unsigned char before = FLAG[F_ENABLED];
  FLAG[F_ENABLED] = 0;
  if (!path) return;
  dictcls = cls_of("NSDictionary");
  if (!dictcls) return;
  dict = cls_obj1(dictcls, "dictionaryWithContentsOfFile:",
                  cls_obj_str(cls_of("NSString"), "stringWithUTF8String:", path));
  if (!dict) return;
  for (i = 0; i < F_COUNT; i++) {
    SID key = cls_obj_str(cls_of("NSString"), "stringWithUTF8String:", PREFS_KEY[i]);
    SID val = msg_obj1(dict, "objectForKey:", key);
    if (!val) continue;
    FLAG[i] = msg_bool(val, "boolValue") ? 1 : 0;
  }
  if (FLAG[F_ENABLED] != before) {
    /* the master switch flipped under a running app: say so once */
    slog("settings - enabled = %s", FLAG[F_ENABLED] ? "on" : "off");
  }
}

static void prefs_defaults(void) {
  int i;
  for (i = 0; i < F_COUNT; i++) FLAG[i] = 1;
#ifdef SULTAN_STANDALONE
  /* No bundle-injected build has a Settings pane, so the master switch cannot
     be flipped from the outside: it starts on, and the sultan.plist file is
     the way to turn it off. */
  FLAG[F_ENABLED] = 1;
#else
  FLAG[F_ENABLED] = 0;
#endif
}

/* ============================================================================
   4. the mark on a message the other side deleted
   Three sources, in this order, because the id is only known when this dylib
   saw the revoke itself:
     1. the build's own state of the message (isRevoked / isDeleted / ...);
     2. the id kept from the revoke hook;
     3. the placeholder text the app writes where the message was.
   A message that arrived before the tweak loaded is still caught by 1 and 3.
   ========================================================================= */

#define BADGE_TAG   0x57545452      /* "WTTR" */
#define BADGE_W     22.0
#define BADGE_H     18.0
#define BADGE_MAX   400
#define BADGE_GLYPH "\xE2\x9D\x8C"  /* U+274C - a plain BMP cross, in every font the app ships */

static char REVOKED[BADGE_MAX][48];
static int  REVOKED_N = 0;
static int  REVOKED_AT = 0;

static void uid_of(SID msg, char *out, unsigned long cap) {
  static const char *names[] = { "stanzaID", "messageID", "uuid", "uniqueKey", 0 };
  int i;
  out[0] = 0;
  if (!msg) return;
  for (i = 0; names[i]; i++) {
    const char *c;
    if (!responds(msg, names[i])) continue;
    c = cstr(msg_obj(msg, names[i]));
    if (c && *c) {
      unsigned long n = strlen(c);
      if (n >= cap) n = cap - 1;
      memcpy(out, c, n);
      out[n] = 0;
      return;
    }
  }
}

static void remember_revoked(SID msg) {
  char id[48];
  int i, slot;
  unsigned long n;
  uid_of(msg, id, sizeof(id));
  if (!id[0]) return;
  for (i = 0; i < REVOKED_N; i++) if (strcmp(REVOKED[i], id) == 0) return;
  slot = REVOKED_AT % BADGE_MAX;
  n = strlen(id);
  if (n >= sizeof(REVOKED[0])) n = sizeof(REVOKED[0]) - 1;
  memcpy(REVOKED[slot], id, n);
  REVOKED[slot][n] = 0;
  REVOKED_AT++;
  if (REVOKED_N < BADGE_MAX) REVOKED_N++;
}

static int revoked_known(const char *id) {
  int i;
  if (!id || !*id) return 0;
  for (i = 0; i < REVOKED_N; i++) if (strcmp(REVOKED[i], id) == 0) return 1;
  return 0;
}

static int looks_deleted(const char *t) {
  if (!t || !*t) return 0;
  if (strstr(t, "This message was deleted")) return 1;
  if (strstr(t, "You deleted this message")) return 1;
  if (strstr(t, "\xD8\xAA\xD9\x85 \xD8\xAD\xD8\xB0\xD9\x81")) return 1;   /* "تم حذف" */
  return 0;
}

static const char *state_of(SID msg) {
  static const char *flags[] = { "isRevoked", "isDeleted", "wasRevoked", "isRevokedForMe", "isMessageRevoked", 0 };
  int i;
  if (!msg) return 0;
  for (i = 0; flags[i]; i++) {
    if (!responds(msg, flags[i])) continue;
    if (msg_bool(msg, flags[i])) return flags[i];
  }
  if (responds(msg, "revokedDate")) {
    if (msg_obj(msg, "revokedDate")) return "revokedDate";
  }
  return 0;
}

/* The message a bubble cell shows: the focused message, the cell's message, or
   the first of the cell data's messages. A name the build does not answer is
   passed over instead of assumed. */
static SID cell_message(SID cell) {
  static const char *names[] = { "focusedMessage", "message", "primaryMessage", 0 };
  static const char *dnames[] = { "messages", "message", 0 };
  int i, k;
  for (i = 0; names[i]; i++) {
    SID m;
    if (!responds(cell, names[i])) continue;
    m = msg_obj(cell, names[i]);
    if (m) return m;
  }
  if (responds(cell, "cellData")) {
    SID data = msg_obj(cell, "cellData");
    for (k = 0; data && dnames[k]; k++) {
      SID v;
      if (!responds(data, dnames[k])) continue;
      v = msg_obj(data, dnames[k]);
      if (!v) continue;
      if (responds(v, "firstObject")) {
        SID one = msg_obj(v, "firstObject");
        if (one) return one;
      }
      return v;
    }
  }
  return 0;
}

static const char *class_name_of(SID o) { return o ? object_getClassName(o) : "nil"; }

static int has_class(SID o, const char *name) {
  return o && strcmp(class_name_of(o), name) == 0;
}

/* The bubble the text sits in, so the mark goes next to it and not on it. */
static SID bubble_in(SID content) {
  SID stack[128];
  int top = 0, budget = 1500;
  if (!content) return 0;
  stack[top++] = content;
  while (top > 0 && budget-- > 0) {
    SID v = stack[--top];
    SID subs;
    long n, i;
    if (!responds(v, "subviews")) continue;
    subs = msg_obj(v, "subviews");
    n = subs ? msg_long(subs, "count") : 0;
    if (n > 200) n = 200;
    for (i = 0; i < n; i++) {
      SID kid = msg_obj1(subs, "objectAtIndex:", (SID)(long)i);
      const char *cn;
      if (!kid) continue;
      cn = class_name_of(kid);
      if (cn && (strstr(cn, "WAMessageContainerView") || strstr(cn, "WAMessageContainerHostingView"))) return kid;
      if (top < 120) stack[top++] = kid;
    }
  }
  return 0;
}

static SRECT badge_rect(SID content, SID msg) {
  SRECT r;
  SRECT b = msg_rect(content, "bounds");
  int outgoing = 1;
  if (b.w <= 0) b.w = 320;
  if (b.h <= 0) b.h = 44;
  if (msg && responds(msg, "isFromMe")) outgoing = msg_bool(msg, "isFromMe") ? 1 : 0;
  r.x = outgoing ? b.w - BADGE_W - 4 : 4;
  r.y = b.h - BADGE_H - 2;
  r.w = BADGE_W;
  r.h = BADGE_H;
  if (r.y < 0) r.y = 0;
  {
    SID bubble = bubble_in(content);
    if (bubble) {
      SRECT br = msg_rect_rect_obj(content, "convertRect:fromView:", msg_rect(bubble, "bounds"), bubble);
      if (br.w > 4) {
        outgoing = (br.x + br.w / 2) > (b.w / 2);
        r.x = outgoing ? (br.x - BADGE_W - 6) : (br.x + br.w + 6);
        r.y = br.y + br.h / 2 - BADGE_H / 2;
      }
    }
  }
  if (r.x < 2) r.x = 2;
  if (r.x > b.w - BADGE_W - 2) r.x = b.w - BADGE_W - 2;
  if (r.y < 0) r.y = 0;
  return r;
}

/* The cell lays itself out, then the mark is placed on it - or hidden when the
   switch is off or the message is not one that was deleted. */
static int paint_badge(SID cell) {
  SID content, badge = 0, msg = 0;
  const char *why = 0;
  if (!cell) return 0;
  content = responds(cell, "contentView") ? msg_obj(cell, "contentView") : 0;
  if (!content) return 0;
  if (responds(content, "viewWithTag:")) badge = msg_obj1(content, "viewWithTag:", (SID)(long)BADGE_TAG);

  if (!ON(F_TRASH_MARK)) {
    if (badge) msg_void_bool(badge, "setHidden:", 1);
    return 0;
  }

  msg = cell_message(cell);
  why = state_of(msg);
  if (!why && msg) {
    char id[48];
    uid_of(msg, id, sizeof(id));
    if (revoked_known(id)) why = "id";
  }
  if (!why && msg) {
    if (looks_deleted(cstr(responds(msg, "text") ? msg_obj(msg, "text") : 0))) why = "text";
  }

  if (!badge) {
    SCLS label = cls_of("UILabel");
    SCLS fontcls = cls_of("UIFont");
    SCLS colourcls = cls_of("UIColor");
    if (!why) return 0;
    if (!label) return 0;
    badge = cls_obj(label, "alloc");
    badge = msg_obj(badge, "init");
    if (!badge) return 0;
    msg_void_long(badge, "setTag:", BADGE_TAG);
    msg_void_obj(badge, "setText:", cls_obj_str(cls_of("NSString"), "stringWithUTF8String:", BADGE_GLYPH));
    msg_void_long(badge, "setNumberOfLines:", 1);
    if (fontcls) {
      SID font = ((SID (*)(SCLS, SSEL, double))objc_msgSend)(fontcls, sel_of("systemFontOfSize:"), 12.0);
      if (font) msg_void_obj(badge, "setFont:", font);
    }
    msg_void_long(badge, "setTextAlignment:", 1);
    if (colourcls) {
      SID bg = ((SID (*)(SCLS, SSEL, double, double))objc_msgSend)(colourcls, sel_of("colorWithWhite:alpha:"), 0.0, 0.55);
      if (bg) msg_void_obj(badge, "setBackgroundColor:", bg);
    }
    if (responds(badge, "layer")) {
      SID layer = msg_obj(badge, "layer");
      if (layer) msg_void_dbl(layer, "setCornerRadius:", BADGE_H / 2.0);
    }
    msg_void_bool(badge, "setClipsToBounds:", 1);
    msg_void_obj(content, "addSubview:", badge);
  }

  msg_void_rect(badge, "setFrame:", badge_rect(content, msg));
  msg_void_bool(badge, "setHidden:", why ? 0 : 1);
  if (why) msg_void_obj(content, "bringSubviewToFront:", badge);
  return why ? 1 : 0;
}

/* The cells on screen, walked from the app's windows down. The app never lays
   out a cell whose revoke was dropped, so the repaint is asked from here. */
static int sweep_once(void) {
  SCLS appcls = cls_of("UIApplication");
  SID app, windows;
  SID stack[256];
  int top = 0, seen = 0, marked = 0, budget = 3000;
  long n = 0, i;
  if (!appcls) return 0;
  app = cls_obj(appcls, "sharedApplication");
  if (!app) return 0;
  windows = msg_obj(app, "windows");
  if (!windows) return 0;
  n = msg_long(windows, "count");
  if (n > 24) n = 24;
  for (i = 0; i < n; i++) {
    SID w = msg_obj1(windows, "objectAtIndex:", (SID)(long)i);
    if (w && top < 250) stack[top++] = w;
  }
  while (top > 0 && budget-- > 0) {
    SID v = stack[--top];
    SID subs;
    long cn, k;
    if (has_class(v, "WAMessageBubbleTableViewCell")) {
      seen++;
      if (paint_badge(v)) marked++;
      continue;
    }
    if (!responds(v, "subviews")) continue;
    subs = msg_obj(v, "subviews");
    if (!subs) continue;
    cn = msg_long(subs, "count");
    if (cn > 120) cn = 120;
    for (k = 0; k < cn && top < 250; k++) {
      SID kid = msg_obj1(subs, "objectAtIndex:", (SID)(long)k);
      if (kid) stack[top++] = kid;
    }
  }
  if (seen) slog("badge - %d cell(s) on screen, %d marked", seen, marked);
  return marked;
}

static int sweeps_left = 0;

static void after_revoke(void) { sweeps_left = 3; }

/* ============================================================================
   5. the contact's about, in a thin bar on the chat screen
   ========================================================================= */

#define CHATBAR_TAG 0x57544342 /* "WTCB" */
#define CHATBAR_H   18.0

static const char *about_of(SID contact) {
  static const char *names[] = { "aboutText", "statusText", "aboutTextStatus", 0 };
  int i;
  if (!contact) return 0;
  for (i = 0; names[i]; i++) {
    const char *c;
    if (!responds(contact, names[i])) continue;
    c = cstr(msg_obj(contact, names[i]));
    if (c && *c) return c;
  }
  return 0;
}

static void paint_about(SID vc) {
  SID view, bar = 0, session = 0, contact = 0;
  const char *text = 0;
  if (!vc) return;
  view = responds(vc, "view") ? msg_obj(vc, "view") : 0;
  if (!view) return;
  if (responds(view, "viewWithTag:")) bar = msg_obj1(view, "viewWithTag:", (SID)(long)CHATBAR_TAG);

  if (ON(F_CHATBAR)) {
    if (responds(vc, "chatSession")) session = msg_obj(vc, "chatSession");
    if (session && responds(session, "contact")) contact = msg_obj(session, "contact");
    text = about_of(contact);
  }
  if (!text) {
    if (bar) msg_void_bool(bar, "setHidden:", 1);
    return;
  }
  if (!bar) {
    SCLS label = cls_of("UILabel");
    SCLS fontcls = cls_of("UIFont");
    SCLS colourcls = cls_of("UIColor");
    if (!label) return;
    bar = cls_obj(label, "alloc");
    bar = msg_obj(bar, "init");
    if (!bar) return;
    msg_void_long(bar, "setTag:", CHATBAR_TAG);
    msg_void_long(bar, "setNumberOfLines:", 1);
    if (fontcls) {
      SID font = ((SID (*)(SCLS, SSEL, double))objc_msgSend)(fontcls, sel_of("systemFontOfSize:"), 12.0);
      if (font) msg_void_obj(bar, "setFont:", font);
    }
    msg_void_long(bar, "setTextAlignment:", 1);
    if (colourcls) {
      SID bg = ((SID (*)(SCLS, SSEL, double, double))objc_msgSend)(colourcls, sel_of("colorWithWhite:alpha:"), 0.0, 0.05);
      if (bg) msg_void_obj(bar, "setBackgroundColor:", bg);
    }
    msg_void_obj(view, "addSubview:", bar);
    slog("about bar - drawn on %s", class_name_of(vc));
  }
  {
    SRECT b = msg_rect(view, "bounds");
    SRECT fr;
    fr.x = 0;
    fr.y = 0;
    fr.w = b.w > 0 ? b.w : 320.0;
    fr.h = CHATBAR_H;
    msg_void_rect(bar, "setFrame:", fr);
  }
  msg_void_obj(bar, "setText:", cls_obj_str(cls_of("NSString"), "stringWithUTF8String:", text));
  msg_void_bool(bar, "setHidden:", 0);
  msg_void_obj(view, "bringSubviewToFront:", bar);
}

/* ============================================================================
   6. the hooks
   ========================================================================= */

enum {
  H_RR1, H_RR2, H_RR3, H_RR4, H_RR5, H_RR6, H_RR_READ,
  H_DLV, H_PLAYED,
  H_ST1, H_ST2, H_ST3, H_STVIEW,
  H_PRESENCE,
  H_TYPE5, H_TYPE2A, H_TYPE2B,
  H_REVOKE, H_REVSTATUS, H_REVPROC, H_REVKEEP,
  H_BADGE, H_BADGEREUSE,
  H_EPH3, H_EPH1A, H_EPH1B, H_EPH0,
  H_HDEDGE, H_HDMAXEDGE, H_HDKBYTES,
  H_VOEXPIRE, H_VODATE, H_VODELETE,
  H_ADS10, H_ADS12,
  H_CALL,
  H_CHATBAR_A, H_CHATBAR_B,
  H_FWD_A, H_FWD_B, H_EDITED,
  H_FWDLIMIT, H_FWDLIMITN,
  C_HD_AVAIL, C_HD_DEFAULT, C_HD_LOWSTORAGE, C_HD_JARVIS,
  C_VO_SHOULDEXPIRE, C_VO_EXPIRED, C_VO_PAST, C_VO_OPENED, C_VO_CANOPEN,
  H_COUNT
};

static SIMP g_orig[H_COUNT];
static int  g_missing = 0;
static int  g_installed = 0;
static char g_missing_list[420];

/* --- drop, by arity -------------------------------------------------------- */
#define V0(IDX, FEAT) \
  static void h##IDX(SID s, SSEL c) { \
    if (ON(FEAT)) return; \
    ((void (*)(SID, SSEL))g_orig[IDX])(s, c); }
#define V1(IDX, FEAT) \
  static void h##IDX(SID s, SSEL c, SID a1) { \
    if (ON(FEAT)) return; \
    ((void (*)(SID, SSEL, SID))g_orig[IDX])(s, c, a1); }
#define V2(IDX, FEAT) \
  static void h##IDX(SID s, SSEL c, SID a1, SID a2) { \
    if (ON(FEAT)) return; \
    ((void (*)(SID, SSEL, SID, SID))g_orig[IDX])(s, c, a1, a2); }
#define V3(IDX, FEAT) \
  static void h##IDX(SID s, SSEL c, SID a1, SID a2, SID a3) { \
    if (ON(FEAT)) return; \
    ((void (*)(SID, SSEL, SID, SID, SID))g_orig[IDX])(s, c, a1, a2, a3); }
#define V4(IDX, FEAT) \
  static void h##IDX(SID s, SSEL c, SID a1, SID a2, SID a3, SID a4) { \
    if (ON(FEAT)) return; \
    ((void (*)(SID, SSEL, SID, SID, SID, SID))g_orig[IDX])(s, c, a1, a2, a3, a4); }

/* --- answer "no" ----------------------------------------------------------- */
#define B0(IDX, FEAT) \
  static SBOOL h##IDX(SID s, SSEL c) { \
    if (ON(FEAT)) return 0; \
    return ((SBOOL (*)(SID, SSEL))g_orig[IDX])(s, c); }
#define B1(IDX, FEAT) \
  static SBOOL h##IDX(SID s, SSEL c, SID a1) { \
    if (ON(FEAT)) return 0; \
    return ((SBOOL (*)(SID, SSEL, SID))g_orig[IDX])(s, c, a1); }

/* --- answer a fixed value -------------------------------------------------- */
#define NUM0(IDX, FEAT, VAL) \
  static long h##IDX(SID s, SSEL c) { \
    if (ON(FEAT)) return (long)(VAL); \
    return ((long (*)(SID, SSEL))g_orig[IDX])(s, c); }
#define BOOL0(IDX, FEAT, VAL) \
  static SBOOL h##IDX(SID s, SSEL c) { \
    if (ON(FEAT)) return (VAL) ? 1 : 0; \
    return ((SBOOL (*)(SID, SSEL))g_orig[IDX])(s, c); }

/* --- read receipts --------------------------------------------------------- */
V1(H_RR1,  F_NO_READ)   /* XMPPConnectionMain -sendReadReceiptsForMessagesIfNeeded: */
V2(H_RR2,  F_NO_READ)   /* ... :peripheralDeviceOrigin: */
V1(H_RR3,  F_NO_READ)   /* XMPPConnection -sendReadReceiptsForMessagesIfNeeded: */
B1(H_RR4,  F_NO_READ)   /* +XMPPConnectionMain shouldSendReadReceiptForMessage:userContext: */
B1(H_RR5,  F_NO_READ)   /* +XMPPConnectionMain shouldSendNonSelfReadReceiptForMessage:userContext: */
V3(H_RR6,  F_NO_READ)   /* WAChatManager -sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser: */

/* the chats are still marked read here, only the "tell the other side" flag is cleared */
static void hH_RR_READ(SID s, SSEL c, SID chats, SBOOL read, SBOOL send, SID err) {
  if (ON(F_NO_READ)) {
    ((void (*)(SID, SSEL, SID, SBOOL, SBOOL, SID))g_orig[H_RR_READ])(s, c, chats, read, 0, err);
    return;
  }
  ((void (*)(SID, SSEL, SID, SBOOL, SBOOL, SID))g_orig[H_RR_READ])(s, c, chats, read, send, err);
}

/* --- delivery / played ---------------------------------------------------- */
V1(H_DLV, F_NO_DELIVERY)   /* WAOutgoingAckHandler -sendDeliveryReceiptsForMessageStanzas: */
V1(H_PLAYED, F_NO_PLAYED)  /* XMPPConnectionMain -sendPlayedReceiptsForMessages: */

/* --- status views --------------------------------------------------------- */
V1(H_ST1, F_NO_STATUS_VIEW)
V2(H_ST2, F_NO_STATUS_VIEW)
V0(H_ST3, F_NO_STATUS_VIEW)   /* WAStatusViewerViewController -markCurrentStatusAsViewed */

/* only the status half is dropped: a view-once message keeps its receipt, so
   the sender is not left guessing about that one */
static void hH_STVIEW(SID s, SSEL c, SID msgs, SBOOL isStatus) {
  if (ON(F_NO_STATUS_VIEW) && (isStatus ? 1 : 0)) return;
  ((void (*)(SID, SSEL, SID, SBOOL))g_orig[H_STVIEW])(s, c, msgs, isStatus);
}

/* --- presence ------------------------------------------------------------- */
V2(H_PRESENCE, F_NO_PRESENCE)

/* --- typing / recording ---------------------------------------------------
   chat state 1 = composing, 2 = recording audio. Every other state (paused,
   gone) still goes out, so the other side sees the conversation end normally. */
static void hH_TYPE5(SID s, SSEL c, long state, SID jid, SBOOL needsUpdate, SBOOL metaAI, SID agentJID) {
  if (ON(F_NO_TYPING) && (state == 1 || state == 2)) return;
  ((void (*)(SID, SSEL, long, SID, SBOOL, SBOOL, SID))g_orig[H_TYPE5])(s, c, state, jid, needsUpdate, metaAI, agentJID);
}
static void hH_TYPE2A(SID s, SSEL c, long state, SID jid) {
  if (ON(F_NO_TYPING) && (state == 1 || state == 2)) return;
  ((void (*)(SID, SSEL, long, SID))g_orig[H_TYPE2A])(s, c, state, jid);
}
static void hH_TYPE2B(SID s, SSEL c, long state, SID jid) {
  if (ON(F_NO_TYPING) && (state == 1 || state == 2)) return;
  ((void (*)(SID, SSEL, long, SID))g_orig[H_TYPE2B])(s, c, state, jid);
}

/* --- deleted messages stay, and the id is kept for the mark --------------- */
static void hH_REVOKE(SID s, SSEL c, SID msg, SID triggerID, SID date, SBOOL outOfOrder, SID admin, SBOOL defer) {
  if (ON(F_ANTI_REVOKE)) {
    remember_revoked(msg);
    if (ON(F_TRASH_MARK)) after_revoke();
    return;
  }
  ((void (*)(SID, SSEL, SID, SID, SID, SBOOL, SID, SBOOL))g_orig[H_REVOKE])(s, c, msg, triggerID, date, outOfOrder, admin, defer);
}
V2(H_REVSTATUS, F_ANTI_REVOKE)
V4(H_REVPROC, F_ANTI_REVOKE)

static int hH_REVKEEP(SID s, SSEL c, SID a1, SID a2, SID a3, SID a4, SBOOL tooOld, SBOOL payment, SBOOL poll) {
  if (ON(F_ANTI_REVOKE)) return 1;
  return ((int (*)(SID, SSEL, SID, SID, SID, SID, SBOOL, SBOOL, SBOOL))g_orig[H_REVKEEP])(s, c, a1, a2, a3, a4, tooOld, payment, poll);
}

/* --- the mark on the cell ------------------------------------------------- */
static void hH_BADGE(SID s, SSEL c) {
  ((void (*)(SID, SSEL))g_orig[H_BADGE])(s, c);
  paint_badge(s);
}
static void hH_BADGEREUSE(SID s, SSEL c) {
  SID content = responds(s, "contentView") ? msg_obj(s, "contentView") : 0;
  if (content && responds(content, "viewWithTag:")) {
    SID badge = msg_obj1(content, "viewWithTag:", (SID)(long)BADGE_TAG);
    if (badge) msg_void_bool(badge, "setHidden:", 1);
  }
  ((void (*)(SID, SSEL))g_orig[H_BADGEREUSE])(s, c);
}

/* --- disappearing messages ------------------------------------------------ */
V3(H_EPH3, F_KEEP_EPHEMERAL)
V1(H_EPH1A, F_KEEP_EPHEMERAL)
V1(H_EPH1B, F_KEEP_EPHEMERAL)
V0(H_EPH0, F_KEEP_EPHEMERAL)

/* --- always HD: the sizes the picker and the transcoder ask for ----------- */
NUM0(H_HDEDGE, F_HD_ALWAYS, 16384)
NUM0(H_HDMAXEDGE, F_HD_ALWAYS, 16384)
NUM0(H_HDKBYTES, F_HD_ALWAYS, 102400)

/* --- view once opens again ------------------------------------------------ */
V0(H_VOEXPIRE, F_VIEW_ONCE)
V2(H_VODATE, F_VIEW_ONCE)
V2(H_VODELETE, F_VIEW_ONCE)

/* --- status ads: the viewer is built with disableAds = YES ---------------- */
static SID hH_ADS10(SID s, SSEL c, SID a0, SID a1, SID a2, SID a3, SID a4, SID a5, SID a6, SID a7, SID a8, SID a9) {
  if (ON(F_HIDE_STATUS_ADS)) a7 = (SID)(long)1;
  return ((SID (*)(SID, SSEL, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID))g_orig[H_ADS10])(s, c, a0, a1, a2, a3, a4, a5, a6, a7, a8, a9);
}
static SID hH_ADS12(SID s, SSEL c, SID a0, SID a1, SID a2, SID a3, SID a4, SID a5, SID a6, SID a7, SID a8, SID a9, SID a10, SID a11) {
  if (ON(F_HIDE_STATUS_ADS)) a8 = (SID)(long)1;
  return ((SID (*)(SID, SSEL, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID))g_orig[H_ADS12])(s, c, a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11);
}

/* --- incoming calls ------------------------------------------------------- */
static void hH_CALL(SID s, SSEL c, SID a1, SID a2, SID a3, SID a4, SID a5, SID a6, SID a7, SID a8, SID a9, SID a10, SID a11, SID a12, SID a13, SID a14) {
  if (ON(F_BLOCK_CALLS)) return;
  ((void (*)(SID, SSEL, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID, SID))g_orig[H_CALL])(s, c, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14);
}

/* --- the about bar -------------------------------------------------------- */
static void hH_CHATBAR_A(SID s, SSEL c) {
  ((void (*)(SID, SSEL))g_orig[H_CHATBAR_A])(s, c);
  paint_about(s);
}
static void hH_CHATBAR_B(SID s, SSEL c) {
  ((void (*)(SID, SSEL))g_orig[H_CHATBAR_B])(s, c);
  paint_about(s);
}

/* --- 3.1: the labels, and the five-chat gate ------------------------------ */
B0(H_FWD_A, F_HIDE_FORWARDED)   /* -isForward */
B0(H_FWD_B, F_HIDE_FORWARDED)   /* -isFrequentlyForwarded */
B0(H_EDITED, F_HIDE_EDITED)     /* -isEdited */
B1(H_FWDLIMIT, F_UNLIMITED_FORWARD)
NUM0(H_FWDLIMITN, F_UNLIMITED_FORWARD, 1000)

/* --- constants: answered with one value, and put back when the switch is off */
BOOL0(C_HD_AVAIL, F_HD_ALWAYS, 1)
BOOL0(C_HD_DEFAULT, F_HD_ALWAYS, 1)
BOOL0(C_HD_LOWSTORAGE, F_HD_ALWAYS, 0)
BOOL0(C_HD_JARVIS, F_HD_ALWAYS, 0)
BOOL0(C_VO_SHOULDEXPIRE, F_VIEW_ONCE, 0)
BOOL0(C_VO_EXPIRED, F_VIEW_ONCE, 0)
BOOL0(C_VO_PAST, F_VIEW_ONCE, 0)
BOOL0(C_VO_OPENED, F_VIEW_ONCE, 0)
BOOL0(C_VO_CANOPEN, F_VIEW_ONCE, 1)

/* ============================================================================
   7. the table
   class, selector, body, the slot its original is kept in, and whether it is a
   class method ("+" at the front of the class name). Everything the dylib
   touches is on this list, and nothing off it is touched.
   ========================================================================= */

typedef struct {
  const char *cls;
  const char *sel;
  SIMP hook;
  int slot;
  int meta;
} HOOKDEF;

static const HOOKDEF HOOKS[] = {
  { "XMPPConnectionMain", "sendReadReceiptsForMessagesIfNeeded:", (SIMP)hH_RR1, H_RR1, 0 },
  { "XMPPConnectionMain", "sendReadReceiptsForMessagesIfNeeded:peripheralDeviceOrigin:", (SIMP)hH_RR2, H_RR2, 0 },
  { "XMPPConnection", "sendReadReceiptsForMessagesIfNeeded:", (SIMP)hH_RR3, H_RR3, 0 },
  { "+XMPPConnectionMain", "shouldSendReadReceiptForMessage:userContext:", (SIMP)hH_RR4, H_RR4, 1 },
  { "+XMPPConnectionMain", "shouldSendNonSelfReadReceiptForMessage:userContext:", (SIMP)hH_RR5, H_RR5, 1 },
  { "WAChatManager", "sendReadReceiptsForMessagesBeforeAndIncludingMessage:inChatSession:isMarkedByUser:", (SIMP)hH_RR6, H_RR6, 0 },
  { "WAChatManager", "markChatSessions:read:sendReadReceipts:error:", (SIMP)hH_RR_READ, H_RR_READ, 0 },

  { "WAOutgoingAckHandler", "sendDeliveryReceiptsForMessageStanzas:", (SIMP)hH_DLV, H_DLV, 0 },
  { "XMPPConnectionMain", "sendPlayedReceiptsForMessages:", (SIMP)hH_PLAYED, H_PLAYED, 0 },

  { "WAStatusXMPPService", "sendReadReceiptsForStatuses:", (SIMP)hH_ST1, H_ST1, 0 },
  { "WAStatusXMPPService", "resendPendingReadReceiptsWithMinDate:limit:", (SIMP)hH_ST2, H_ST2, 0 },
  { "WAStatusViewerViewController", "markCurrentStatusAsViewed", (SIMP)hH_ST3, H_ST3, 0 },
  { "XMPPConnectionMain", "sendViewReceiptsForMessagesIfNeeded:isStatusReceipt:", (SIMP)hH_STVIEW, H_STVIEW, 0 },

  { "XMPPPresenceControllerMain", "reallySendPresenceWithNickname:presence:", (SIMP)hH_PRESENCE, H_PRESENCE, 0 },

  { "XMPPPresenceControllerMain", "reportChatState:forJID:needsChatStateUpdate:isMetaAIMentioned:mentionedAgentJID:", (SIMP)hH_TYPE5, H_TYPE5, 0 },
  { "WAChatManager", "changeOutgoingChatState:forJID:", (SIMP)hH_TYPE2A, H_TYPE2A, 0 },
  { "WAChatManager", "changeOutgoingChatState:forChatJID:", (SIMP)hH_TYPE2B, H_TYPE2B, 0 },

  { "WAChatStorage", "revokeIncomingMessage:triggeredByMessageWithID:onDate:outOfOrder:revokedByAdminUserJID:deferAction:", (SIMP)hH_REVOKE, H_REVOKE, 0 },
  { "WAStatusRevokeManager", "revokeIncomingStatus:senderJID:", (SIMP)hH_REVSTATUS, H_REVSTATUS, 0 },
  { "WADecryptedMessagePayloadMessageProcessorRevoke", "revokeIncomingWAStatusMessage:senderJID:isFromMe:userContext:", (SIMP)hH_REVPROC, H_REVPROC, 0 },
  { "WADecryptedMessagePayloadMessageProcessorRevoke", "shouldQuietlyIgnoreDisallowedRevokeMessageStanza:input:messageToRevoke:messageRevocationSignal:revokeTooOld:revokePayment:pollAddOptionRevoke:", (SIMP)hH_REVKEEP, H_REVKEEP, 0 },

  { "WAMessageBubbleTableViewCell", "layoutSubviews", (SIMP)hH_BADGE, H_BADGE, 0 },
  { "WAMessageBubbleTableViewCell", "prepareForReuse", (SIMP)hH_BADGEREUSE, H_BADGEREUSE, 0 },

  { "WAChatStorage", "deleteExpiredEphemeralMessages:forcedUIRefresh:completion:", (SIMP)hH_EPH3, H_EPH3, 0 },
  { "WAChatStorage", "deleteExpiredEphemeralMessageInBackgroundWithMessageID:", (SIMP)hH_EPH1A, H_EPH1A, 0 },
  { "WAChatStorage", "clearChatPreviewAndDeleteExpiredEphemeralMessageInBackgroundWithMessageID:", (SIMP)hH_EPH1B, H_EPH1B, 0 },
  { "WAEphemeralMessagesController", "scheduleRemoveExpiredMessagesTask", (SIMP)hH_EPH0, H_EPH0, 0 },

  { "WAMultiSendMediaItemQuality", "imageMaximumEdge", (SIMP)hH_HDEDGE, H_HDEDGE, 0 },
  { "WAABProperties", "image_max_edge", (SIMP)hH_HDMAXEDGE, H_HDMAXEDGE, 0 },
  { "WAABProperties", "image_max_kbytes", (SIMP)hH_HDKBYTES, H_HDKBYTES, 0 },

  { "WAMessage", "markViewOnceMessageExpiredIfPossible", (SIMP)hH_VOEXPIRE, H_VOEXPIRE, 0 },
  { "WAMessage", "setViewOnceMessageExpirationDate:postUpdateNotification:", (SIMP)hH_VODATE, H_VODATE, 0 },
  { "WAChatStorage", "deleteExpiredViewOnceContent:completion:", (SIMP)hH_VODELETE, H_VODELETE, 0 },

  { "WAStatusViewerViewController", "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:userContext:", (SIMP)hH_ADS10, H_ADS10, 0 },
  { "WAStatusViewerViewController", "initWithStatus:initialStatusInfo:statusInfoItems:chainedStatusInfoItems:prebuiltSections:autoAdvanceChatSession:fromOrigin:originIndex:disableAds:shownFromStatusDetailScreen:behaviorConfig:userContext:", (SIMP)hH_ADS12, H_ADS12, 0 },

  { "WACallManager", "reportIncomingCallFromCallerJID:participantJIDs:lidToPhoneMapping:usernameMapping:totalGroupParticipantCount:callID:groupJID:isVideo:isGroupCall:isCallLinkCall:isCAPICall:isParticipantCoexUser:forceToReport:isVoiceChat:", (SIMP)hH_CALL, H_CALL, 0 },

  { "WAChatViewController", "viewDidLayoutSubviews", (SIMP)hH_CHATBAR_A, H_CHATBAR_A, 0 },
  { "WAChatViewControllerNew", "viewDidLayoutSubviews", (SIMP)hH_CHATBAR_B, H_CHATBAR_B, 0 },

  { "WATextMessageSliceModelSnapshot", "isForward", (SIMP)hH_FWD_A, H_FWD_A, 0 },
  { "WATextMessageSliceModelSnapshot", "isFrequentlyForwarded", (SIMP)hH_FWD_B, H_FWD_B, 0 },
  { "WATextMessageSliceModelSnapshot", "isEdited", (SIMP)hH_EDITED, H_EDITED, 0 },
  { "WAMessagePresenterHelper", "areMessagesWithinForwardLimit:", (SIMP)hH_FWDLIMIT, H_FWDLIMIT, 0 },
  { "WAMessagePresenterHelper", "forwardLimit", (SIMP)hH_FWDLIMITN, H_FWDLIMITN, 0 },

  { "WAMediaEditorConfiguration", "isHDQualitySelectionAvailable", (SIMP)hC_HD_AVAIL, C_HD_AVAIL, 0 },
  { "WAABProperties", "media_default_hd_upload_quality_enabled", (SIMP)hC_HD_DEFAULT, C_HD_DEFAULT, 0 },
  { "WAABProperties", "ignore_default_hd_upload_quality_on_low_storage", (SIMP)hC_HD_LOWSTORAGE, C_HD_LOWSTORAGE, 0 },
  { "WAABProperties", "chat_media_quality_m2_jarvis_enabled", (SIMP)hC_HD_JARVIS, C_HD_JARVIS, 0 },

  { "WAMessage", "shouldExpireViewOnceContent", (SIMP)hC_VO_SHOULDEXPIRE, C_VO_SHOULDEXPIRE, 0 },
  { "WAMessage", "isViewOnceExpired", (SIMP)hC_VO_EXPIRED, C_VO_EXPIRED, 0 },
  { "WAMessage", "isPastViewOnceWindow", (SIMP)hC_VO_PAST, C_VO_PAST, 0 },
  { "WAMessage", "isViewOnceOpened", (SIMP)hC_VO_OPENED, C_VO_OPENED, 0 },
  { "WAMessage", "canOpenViewOnceMessages", (SIMP)hC_VO_CANOPEN, C_VO_CANOPEN, 0 }
};

#define HOOK_COUNT ((int)(sizeof(HOOKS) / sizeof(HOOKS[0])))

static void add_missing(const char *cls, const char *sel) {
  unsigned long used = strlen(g_missing_list);
  unsigned long need = strlen(cls) + strlen(sel) + 3;
  if (used + need + 1 >= sizeof(g_missing_list)) return;
  memcpy(g_missing_list + used, cls, strlen(cls));
  used += strlen(cls);
  g_missing_list[used++] = ' ';
  memcpy(g_missing_list + used, sel, strlen(sel));
  used += strlen(sel);
  g_missing_list[used++] = '|';
  g_missing_list[used] = 0;
  g_missing++;
}

static void install_all(void) {
  int i;
  g_installed = 0;
  g_missing = 0;
  g_missing_list[0] = 0;
  for (i = 0; i < HOOK_COUNT; i++) {
    const HOOKDEF *d = &HOOKS[i];
    const char *name = d->cls;
    SCLS c;
    void *m;
    if (*name == '+') name++;
    c = cls_of(name);
    if (!c) { add_missing(name, d->sel); continue; }
    m = d->meta ? class_getClassMethod(c, sel_of(d->sel)) : class_getInstanceMethod(c, sel_of(d->sel));
    if (!m) { add_missing(name, d->sel); continue; }
    g_orig[d->slot] = method_getImplementation(m);
    method_setImplementation(m, d->hook);
    g_installed++;
  }
  slog("Ready - %d of %d hooks installed; %d on", g_installed, HOOK_COUNT, (int)FLAG[F_ENABLED]);
  if (g_missing > 0) slog("not in this build: %s", g_missing_list);
}

/* ============================================================================
   8. what a message does when the switch is turned while the app runs
   ========================================================================= */

/* One repeating timer on the main run loop in its common modes: it pays the
   repaints a dropped revoke is owed, and every sixth beat it re-reads the
   plist so a switch changed in Filza takes hold without a respawn. */
static SID g_target = 0;
static SID g_timer = 0;
static int g_beat = 0;

static void poll_prefs(void) {
  int i, changed = 0;
  load_prefs();
  for (i = 0; i < F_COUNT; i++) {
    if (FLAG[i] != FLAG_LAST[i]) {
      FLAG_LAST[i] = FLAG[i];
      changed = 1;
    }
  }
  if (changed) slog("settings changed - master %s, %s", FLAG[F_ENABLED] ? "on" : "off", FLAG[F_TRASH_MARK] ? "mark on" : "mark off");
}

static void timer_tick(SID self, SSEL cmd, SID timer) {
  (void)self; (void)cmd; (void)timer;
  if (sweeps_left > 0) {
    if (ON(F_TRASH_MARK)) sweep_once();
    sweeps_left--;
  }
  if (++g_beat >= 6) {
    g_beat = 0;
    poll_prefs();
  }
}

static void boot_imp(SID self, SSEL cmd) {
  SCLS timercls = cls_of("NSTimer");
  SID timer;
  (void)cmd;
  if (!timercls || g_timer) return;
  timer = ((SID (*)(SCLS, SSEL, double, SID, SSEL, SID, SBOOL))objc_msgSend)(
      timercls, sel_of("timerWithTimeInterval:target:selector:userInfo:repeats:"),
      0.5, self, sel_of("tick:"), 0, 1);
  if (!timer) { slog("no timer - switches stay as they were at load"); return; }
  {
    SID loop = cls_obj(cls_of("NSRunLoop"), "mainRunLoop");
    SID mode = cls_obj_str(cls_of("NSString"), "stringWithUTF8String:", "kCFRunLoopCommonModes");
    if (loop && mode) {
      ((void (*)(SID, SSEL, SID, SID))objc_msgSend)(loop, sel_of("addTimer:forMode:"), timer, mode);
    }
  }
  g_timer = timer;
}

static void start_timer(void) {
  SCLS base = cls_of("NSObject");
  SCLS pair;
  SBOOL main;
  if (g_timer) return;
  if (!base) return;
  pair = objc_allocateClassPair(base, "SultanTick", 0);
  if (!pair) return;
  class_addMethod(pair, sel_of("tick:"), (SIMP)timer_tick, "v@:@");
  class_addMethod(pair, sel_of("sultanBoot"), (SIMP)boot_imp, "v@:");
  objc_registerClassPair(pair);
  g_target = cls_obj(pair, "new");
  if (!g_target) return;
  main = ((SBOOL (*)(SCLS, SSEL))objc_msgSend)(cls_of("NSThread"), sel_of("isMainThread"));
  if (main) {
    boot_imp(g_target, sel_of("sultanBoot"));
  } else {
    ((void (*)(SID, SSEL, SSEL, SID, SBOOL))objc_msgSend)(
        g_target, sel_of("performSelectorOnMainThread:withObject:waitUntilDone:"),
        sel_of("sultanBoot"), 0, 0);
  }
}

__attribute__((constructor)) static void sultan_start(void) {
  prefs_defaults();
  load_prefs();
  {
    int i;
    for (i = 0; i < F_COUNT; i++) FLAG_LAST[i] = FLAG[i];
  }
  slog("1.0.0 loaded - master switch %s", FLAG[F_ENABLED] ? "on" : "off");
  if (!FLAG[F_ENABLED]) {
    slog("nothing hooked until \"enabled\" is true in com.sultan.watusi.plist");
    start_timer();
    return;
  }
  install_all();
  start_timer();
}
