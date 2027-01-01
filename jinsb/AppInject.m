//  AppInject.m - see AppInject.h.
#import "AppInject.h"
#include <signal.h>
#import "Bridge.h"
#import "Kernel.h"
#import "Prefs.h"
#import "Script.h"
#import "Sources.h"
#include <mach-o/fat.h>
#include <mach-o/loader.h>
#include <objc/message.h>
#include <dispatch/dispatch.h>

extern void app_log(const char *line);
@implementation TargetApp
@end

// ---------------- the engines ----------------
#define ENGINE(n) \
    extern void ae##n##_inject_set_target(NSString *, NSString *, NSString *, int); extern int ae##n##_inject_bootstrap(void), ae##n##_inject_app_channel(void), ae##n##_rl_start(void), ae##n##_g_rl_ready, ae##n##_g_inj_armed; \
    extern void ae##n##_script_set_active(NSString *, BOOL); extern BOOL ae##n##_script_is_running(NSString *); extern NSString *ae##n##_script_eval(NSString *), *ae##n##_rl_hook_stats(void); extern dispatch_queue_t ae##n##_rl_tweak_queue(void); extern int ae##n##_inj_target_alive(void);
ENGINE(1) ENGINE(2) ENGINE(3) ENGINE(4) ENGINE(5) ENGINE(6)
typedef struct {
    void (*set_target)(NSString *, NSString *, NSString *, int); int (*bootstrap)(void), (*channel)(void), (*start)(void), *ready, *armed;
    void (*set_active)(NSString *, BOOL); BOOL (*is_running)(NSString *); NSString *(*eval)(NSString *), *(*stats)(void); int (*alive)(void);
    __unsafe_unretained NSString *bundle; int used;
} engine;
#define E(n) { ae##n##_inject_set_target, ae##n##_inject_bootstrap, ae##n##_inject_app_channel, ae##n##_rl_start, &ae##n##_g_rl_ready, &ae##n##_g_inj_armed, ae##n##_script_set_active, ae##n##_script_is_running, ae##n##_script_eval, ae##n##_rl_hook_stats, ae##n##_inj_target_alive, nil, 0 }
static engine gE[] = { E(1), E(2), E(3), E(4), E(5), E(6) };
enum { NE = sizeof gE / sizeof *gE };
static engine *gNow; static BOOL gBusy;
static engine *engine_of(NSString *bundle) { for (int i = 0; i < NE; i++) if (gE[i].bundle && *gE[i].ready && [gE[i].bundle isEqualToString:bundle] && gE[i].alive()) return &gE[i]; return NULL; }
BOOL app_is_running_tweaks(NSString *bundle) { return engine_of(bundle) != NULL; }

// ---------------- what SpringBoard knows about the apps ----------------
@interface NSObject (AppInjectRemote)
+ (id)defaultWorkspace; - (NSArray *)allInstalledApplications; + (id)applicationProxyForIdentifier:(NSString *)i;
- (NSString *)applicationIdentifier; - (NSString *)localizedName; - (NSString *)bundleExecutable; - (NSURL *)bundleURL; - (NSURL *)dataContainerURL; - (NSString *)applicationType;
+ (id)sharedInstance; - (id)applicationWithBundleIdentifier:(NSString *)i; - (id)processState; - (int)pid;
- (BOOL)launchApplicationWithIdentifier:(NSString *)i suspended:(BOOL)s;
@end
static TargetApp *describe(id proxy) {
    NSString *bundle = [proxy applicationIdentifier], *exe = [proxy bundleExecutable]; if (!bundle.length || !exe.length) return nil;
    TargetApp *a = [TargetApp new]; a.bundle = bundle; a.executable = exe; a.name = [proxy localizedName] ?: bundle; return a;
}
static void locations(TargetApp *a) {       // the two paths, asked for only when they are needed
    id proxy = [(id)rl_getClass("LSApplicationProxy") applicationProxyForIdentifier:a.bundle];
    NSString *(^path)(id) = ^NSString *(id url) { NSString *p = url ? ((NSString *(*)(id, SEL))objc_msgSend)(url, @selector(path)) : nil; return p.length && ![p hasPrefix:@"/private"] ? [@"/private" stringByAppendingString:p] : p; };
    a.path = path([proxy bundleURL]); a.container = path([proxy dataContainerURL]);
}
// ---------------- which app a bundle id means ----------------
// A package names an app by bundle id, in "app" or in "filter_targets". The phone reports the id the app has now:
// the same app can move between com./net./org. from one release to the next and keeps the rest of its id
// (whatsapp.WhatsApp after the vendor part). So what a package names is looked up among the apps that are really
// there: an id a package names lands on the app the phone reports, and an id no app has never becomes a row.
static NSMutableDictionary<NSString *, NSString *> *gById, *gByTail; static NSTimeInterval gIndexedAt;
static NSString *tail_of(NSString *bundle) {            // "net.whatsapp.WhatsApp" -> "whatsapp.whatsapp"
    NSArray *c = [bundle componentsSeparatedByString:@"."]; if (c.count < 3) return nil;
    return [[NSString stringWithFormat:@"%@.%@", c[c.count - 2], c[c.count - 1]] lowercaseString];
}
static void index_note(NSString *bundle) {
    if (!bundle.length) return; if (!gById) gById = [NSMutableDictionary dictionary]; if (!gByTail) gByTail = [NSMutableDictionary dictionary];
    gById[bundle.lowercaseString] = bundle; NSString *t = tail_of(bundle); if (t.length && !gByTail[t]) gByTail[t] = bundle;
}
NSString *app_installed_bundle(NSString *declared) {
    if (![declared isKindOfClass:NSString.class] || !declared.length) return nil;
    if (!gById || NSDate.date.timeIntervalSince1970 - gIndexedAt > 2.0) app_list();     // fills the index
    NSString *exact = gById[declared.lowercaseString]; if (exact.length) return exact;
    NSString *t = tail_of(declared), *byTail = t.length ? gByTail[t] : nil; return byTail.length ? byTail : nil;
}
TargetApp *app_describe(NSString *bundle) {
    NSString *real = app_installed_bundle(bundle); if (!real) return nil; TargetApp *a = nil;
    @try { a = describe([(id)rl_getClass("LSApplicationProxy") applicationProxyForIdentifier:real]); } @catch (id e) { a = nil; }
    if (!a) { a = [TargetApp new]; a.bundle = real; }
    if (!a.bundle.length) a.bundle = real; if (!a.name.length) a.name = real; return a;
}
NSArray<TargetApp *> *app_list(void) {
    if (!g_rl_ready) return @[]; NSMutableArray *out = [NSMutableArray array];
    gById = [NSMutableDictionary dictionary]; gByTail = [NSMutableDictionary dictionary];
    @try { for (id p in [[(id)rl_getClass("LSApplicationWorkspace") defaultWorkspace] allInstalledApplications]) {
            @try { index_note([p applicationIdentifier]); } @catch (id x) { }     // every app, system ones too: a tweak may name one
            if (![[p applicationType] isEqualToString:@"User"]) continue;
            TargetApp *a = describe(p); if (a && ![a.bundle isEqualToString:NSBundle.mainBundle.bundleIdentifier]) [out addObject:a]; }
    } @catch (id e) { rl_log(@"[APPS] list of apps: %@", e); }
    gIndexedAt = NSDate.date.timeIntervalSince1970;
    return [out sortedArrayUsingComparator:^NSComparisonResult(TargetApp *x, TargetApp *y) { return [x.name localizedCaseInsensitiveCompare:y.name]; }];
}
static int pid_of(NSString *bundle) {
    @try { id state = [[[(id)rl_getClass("SBApplicationController") sharedInstance] applicationWithBundleIdentifier:bundle] processState]; return state ? [state pid] : 0; } @catch (id e) { return 0; }
}
static void open_app(NSString *bundle, BOOL behind) {
    @try { [(id)[(id)rl_getClass("UIApplication") sharedApplication] launchApplicationWithIdentifier:bundle suspended:behind]; } @catch (id e) { rl_log(@"[APPS] opening %@: %@", bundle, e); }
}
static int is_arm64e(NSString *file) {      // apps from the App Store are arm64: their pointers carry no signatures
    NSFileHandle *h = [NSFileHandle fileHandleForReadingAtPath:file]; NSData *d = [h readDataUpToLength:4096 error:nil]; if (d.length < 32) return 0;
    const struct mach_header_64 *m = d.bytes; if (m->magic == MH_MAGIC_64) return (m->cpusubtype & ~CPU_SUBTYPE_MASK) == CPU_SUBTYPE_ARM64E;
    const struct fat_header *f = d.bytes; if (OSSwapBigToHostInt32(f->magic) != FAT_MAGIC) return 0;
    const struct fat_arch *a = (const void *)(f + 1); for (uint32_t i = 0; i < OSSwapBigToHostInt32(f->nfat_arch) && i < 8; i++)
        if (OSSwapBigToHostInt32(a[i].cputype) == CPU_TYPE_ARM64 && (OSSwapBigToHostInt32(a[i].cpusubtype) & ~CPU_SUBTYPE_MASK) == CPU_SUBTYPE_ARM64E) return 1;
    return 0;
}

// ---------------- entering an app ----------------
static void kernel_part(void) { int r = gNow->bootstrap(); app_log(r == 2 ? "[APPS] the app's threads are prepared" : "[APPS] the app could not be prepared"); }
// front: the app is brought on screen after the engine is in (the Inject row of the Apps tab).
// Not front: the watcher at the bottom of this file - the app is running already, and nothing on screen changes.
static NSString *enter(NSString *bundle, BOOL front) {
    if (!g_rl_ready) return T(@"Tap Inject on the Log tab first.");
    NSString *real = app_installed_bundle(bundle);          // a package may name a com. id for an app the phone calls net.
    if (!real) return T(@"This app is not installed."); bundle = real;
    if (engine_of(bundle)) { if (front) open_app(bundle, NO); return nil; }
    engine *e = NULL; for (int i = 0; i < NE && !e; i++) if (!gE[i].used) e = &gE[i];
    if (!e) return T(@"This run of jinsb has entered as many apps as it can. Close jinsb, open it again and tap Inject.");
    TargetApp *a = nil; @try { a = describe([(id)rl_getClass("LSApplicationProxy") applicationProxyForIdentifier:bundle]); if (a) locations(a); } @catch (id x) { rl_log(@"[APPS] %@: %@", bundle, x); }
    if (!a.path.length || !a.container.length) return T(@"This app is not installed.");
    if (!pid_of(bundle)) {          // it has to run, asleep behind this app
        if (!front) return T(@"The app is not running.");      // the watcher enters an app that is up, it never starts one
        rl_log(@"[APPS] starting %@ in the background", a.name); open_app(bundle, YES);
        for (int i = 0; i < 40 && !pid_of(bundle); i++) usleep(250000);
        if (!pid_of(bundle)) return T(@"The app could not be started. Open it once, come back and try again.");
        sleep(4);
    }
    int e64 = is_arm64e([a.path stringByAppendingPathComponent:a.executable]);
    rl_log(@"[APPS] entering %@ (%@, pid %d, %s)", a.name, bundle, pid_of(bundle), e64 ? "arm64e" : "arm64");
    e->used = 1; gNow = e; e->bundle = CFBridgingRelease(CFRetain((__bridge CFTypeRef)[bundle copy])); static NSMutableArray *kept; if (!kept) kept = [NSMutableArray array]; [kept addObject:e->bundle];
    e->set_target(a.executable, bundle, a.container, e64); *e->armed = 0;
    // The app stands still while its threads are looked at: a thread that ends in that time leaves freed memory behind, and
    // reading that is a kernel panic (three of them on 31 Dec 2026, in apps that had just been started).
    int pid = pid_of(bundle); if (!pid || (int)rl_c("kill", 2, (uint64_t)pid, (uint64_t)SIGSTOP)) { e->used = 0; e->bundle = nil; return T(@"The app could not be prepared, see the Log tab. Close it, open it again and try once more."); }
    usleep(300000); kernel_run(kernel_part);
    if ((int)rl_c("kill", 2, (uint64_t)pid, (uint64_t)SIGCONT)) rl_log(@"[APPS] %@ could not be woken again: close it", a.name);
    if (!*e->armed) { e->used = 0; e->bundle = nil; return T(@"The app could not be prepared, see the Log tab. Close it, open it again and try once more."); }
    if (front) open_app(bundle, NO);        // its threads run again and one of them calls in. The watcher leaves the screen alone

    if (e->channel() || e->start()) return T(@"No connection to the app, see the Log tab. Close the app and try again.");
    rl_log(@"[APPS] === tweaks run in %@ ===", a.name); return nil;
}
static void inject_mode(NSString *bundle, BOOL front, void (^done)(NSString *)) {
    if (gBusy) { if (done) done(T(@"Another app is being entered right now.")); return; } gBusy = YES;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{ @autoreleasepool {
        NSString *error = enter(bundle, front); if (error) rl_log(@"[APPS] %@: %@", bundle, error);
        dispatch_async(dispatch_get_main_queue(), ^{ gBusy = NO; if (done) done(error); }); } });
}
void app_inject(NSString *bundle, void (^done)(NSString *)) { inject_mode(bundle, YES, done); }

// ---------------- entering an app again, by itself ----------------
// A tweak lives in the app's own process: while the app is closed there is no process and nothing of the tweak runs.
// What jinsb can do is not miss the next time the app runs - iOS wakes it for pushes, and the user opens it. An app
// with "Keep loaded" on is entered again one or two seconds after its process appears, in the background, and the
// screen is left alone. Nothing is written to disk for this, and the switch off stops the checks for that app.
static NSString *const kAutoKey = @"auto";
static NSMutableDictionary<NSString *, NSNumber *> *gAutoPid;        // bundle -> the process it was last looked at with
static NSMutableDictionary<NSString *, NSDate *> *gAutoNext;         // bundle -> not before this time (after a failure)
static NSArray<NSString *> *gAutoList; static NSTimeInterval gAutoListAt;
static dispatch_source_t gAutoTimer;

int app_slots_all(void) { return NE; }
int app_slots_free(void) { int n = 0; for (int i = 0; i < NE; i++) if (!gE[i].used) n++; return n; }

BOOL app_auto_get(NSString *bundle) {
    NSString *real = app_installed_bundle(bundle) ?: bundle; if (!real.length) return NO;
    id v = prefs_get(real, kAutoKey); return [v respondsToSelector:@selector(boolValue)] && [v boolValue];
}
void app_auto_set(NSString *bundle, BOOL on) {
    NSString *real = app_installed_bundle(bundle) ?: bundle; if (!real.length) return;
    prefs_set(real, kAutoKey, on ? @YES : nil); gAutoList = nil;
    rl_log(@"[APPS] %@: entered again by itself %s", real, on ? "on" : "off");
}
// The list of such apps is asked for every 30 s, not every check: listing the installed apps walks all of them.
static NSArray<NSString *> *auto_apps(void) {
    NSTimeInterval now = NSDate.date.timeIntervalSince1970;
    if (!gAutoList || now - gAutoListAt > 30) { NSMutableArray *a = [NSMutableArray array];
        for (TargetApp *t in app_list()) if (app_auto_get(t.bundle)) [a addObject:t.bundle];
        gAutoList = a; gAutoListAt = now; }
    return gAutoList;
}
static void auto_check(void) {
    if (!g_rl_ready || gBusy) return;
    for (NSString *bundle in auto_apps()) { @autoreleasepool {
        NSString *real = app_installed_bundle(bundle) ?: bundle; if (!real.length) continue;
        if (app_is_running_tweaks(real)) { [gAutoPid removeObjectForKey:real]; [gAutoNext removeObjectForKey:real]; continue; }
        int pid = pid_of(real); NSNumber *seen = gAutoPid[real];
        if (pid) gAutoPid[real] = @(pid); else { [gAutoPid removeObjectForKey:real]; [gAutoNext removeObjectForKey:real]; continue; }
        if (seen && seen.intValue == pid) continue;              // the process that was already looked at
        NSDate *until = gAutoNext[real]; if (until && [until timeIntervalSinceNow] > 0) continue;
        if (!app_slots_free()) { rl_log(@"[APPS] %@ started (%@), but this run of jinsb has no engine left: close jinsb, open it again and it picks up from there", real, bundle);
            gAutoNext[real] = [NSDate dateWithTimeIntervalSinceNow:900]; continue; }
        rl_log(@"[APPS] %@ is running (pid %d): entering it again without opening it", real, pid);
        inject_mode(real, NO, ^(NSString *error) {
            if (error) { gAutoNext[real] = [NSDate dateWithTimeIntervalSinceNow:120];
                rl_log(@"[APPS] %@ could not be entered again: %@", real, error); return; }
            rl_log(@"[APPS] %@: the tweaks are back, nothing was opened", real);
            rl_hold_process(pid);                        // iOS keeps it longer in the background: a closed app keeps its tweaks
        });
    } }
}
void app_auto_start(void) {
    static dispatch_once_t once; dispatch_once(&once, ^{
        gAutoPid = [NSMutableDictionary dictionary]; gAutoNext = [NSMutableDictionary dictionary];
        gAutoTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0));
        dispatch_source_set_timer(gAutoTimer, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(3 * NSEC_PER_SEC)), (int64_t)(2 * NSEC_PER_SEC), (uint64_t)(1 * NSEC_PER_SEC));
        dispatch_source_set_event_handler(gAutoTimer, ^{ @autoreleasepool { auto_check(); } });
        dispatch_resume(gAutoTimer);
        rl_log(@"[APPS] watching the apps set to come back by themselves (every 2 s)");
    });
}

// ---------------- the tweaks ----------------
// What a package says it covers: its "filter_targets" ("*" = every app), its "app", and whatever the user typed
// into its own "apps" setting. All of them are bundle ids, and all of them go through the same lookup.
NSArray<NSString *> *app_tweak_targets(NSDictionary *p) {
    NSMutableArray *t = [NSMutableArray array];
    id listed = p[@"filter_targets"];
    if ([listed isKindOfClass:NSArray.class]) for (id s in listed) if ([s isKindOfClass:NSString.class] && [s length] && ![t containsObject:s]) [t addObject:s];
    id one = p[@"app"]; if ([one isKindOfClass:NSString.class] && [one length] && ![t containsObject:one]) [t addObject:one];
    id typed = prefs_get(p[@"id"], @"apps");
    if ([typed isKindOfClass:NSString.class] && [typed length])
        for (NSString *s in [typed componentsSeparatedByString:@","]) {
            NSString *w = [s stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
            if (w.length && ![t containsObject:w]) [t addObject:w]; }
    return t;
}
static BOOL covers(NSDictionary *p, NSString *bundle) {
    if (!bundle.length) return NO;
    for (NSString *t in app_tweak_targets(p)) {
        if ([t isEqualToString:@"*"]) return YES;
        NSString *real = app_installed_bundle(t) ?: t;
        if ([real caseInsensitiveCompare:bundle] == NSOrderedSame) return YES;
    }
    return NO;
}
NSArray<NSDictionary *> *app_tweaks(NSString *bundle) {
    NSString *real = app_installed_bundle(bundle) ?: bundle; NSMutableArray *a = [NSMutableArray array];
    for (NSDictionary *p in sources_installed()) if (covers(p, real) && rl_device_fits(p[@"only"])) [a addObject:p];
    return a;
}
// The same rule as TweakGuard.availabilityStatus(): the tweak's own code has to be there, or the entry is
// Unavailable and hooks nothing. A package with no "marker" is script-only: there is nothing to look for.
BOOL app_tweak_available(NSString *identifier, NSString **why) {
    if (why) *why = nil;
    NSDictionary *p = sources_installed_package(identifier);
    if (!p) { if (why) *why = T(@"not installed anymore"); return NO; }
    NSString *marker = [p[@"marker"] isKindOfClass:NSString.class] ? p[@"marker"] : nil;
    if (!marker.length) return YES;
    id shipped = p[@"code_shipped"];
    if ([shipped respondsToSelector:@selector(boolValue)] && ![shipped boolValue]) { if (why) *why = T(@"its own code is not in this build"); return NO; }
    if (!NSClassFromString(marker)) { if (why) *why = [NSString stringWithFormat:T(@"no %@ class here"), marker]; return NO; }
    return YES;
}
void tweak_script_set_active(NSString *identifier, BOOL on) {
    NSDictionary *p = sources_installed_package(identifier); BOOL any = NO;
    for (int i = 0; i < NE; i++) if (gE[i].bundle && covers(p, gE[i].bundle)) { gE[i].set_active(identifier, on); any = YES; }
    if (!any) script_set_active(identifier, on);            // nothing of this package runs in an app: SpringBoard gets it
}
BOOL tweak_script_is_running(NSString *identifier) {
    NSDictionary *p = sources_installed_package(identifier);
    for (int i = 0; i < NE; i++) if (gE[i].bundle && covers(p, gE[i].bundle) && gE[i].is_running(identifier)) return YES;
    return app_tweak_targets(p).count ? NO : script_is_running(identifier);
}
NSString *app_eval(NSString *code) { return gNow && *gNow->ready ? gNow->eval(code) : @"no app entered"; }
NSString *app_hook_stats(void) { return gNow && *gNow->ready ? gNow->stats() : @"no app entered"; }
