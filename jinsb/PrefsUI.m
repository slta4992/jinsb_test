//  PrefsUI.m - the "Tweaks" tab: every tweak compiled into the app with its switch, and a page of settings for the
//  tweaks that have some (Prefs.m).
#import "Prefs.h"
#import "Bridge.h"
#import "Sources.h"
#import "Script.h"
#import "AppInject.h"
#import "../tweak_sources/AppData/Prefs/ADPreferencesController.m"

#import "../tweak_sources/PullOverX/Prefs/PODeveloperAvatars.h"
#import "../tweak_sources/PullOverX/Shared/POLocalization.h"
#import <objc/message.h>

// 设置页和浮窗共用本地应用的语言偏好。
NSUInteger POChineseTranslationIndex(void) {
    static NSUInteger variant;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSString *language = [NSBundle preferredLocalizationsFromArray:@[@"en", @"zh-Hans", @"zh-Hant"]
                                                         forPreferences:NSLocale.preferredLanguages].firstObject;
        variant = [language isEqualToString:@"zh-Hans"] ? 0 : [language isEqualToString:@"zh-Hant"] ? 1 : NSNotFound;
    });
    return variant;
}

NSString *POAppLocalizedString(NSString *key, NSString *table) {
    return [NSBundle.mainBundle localizedStringForKey:key value:key table:table];
}

static NSString *PrefUIString(NSString *key) {
    static NSDictionary<NSString *, NSArray<NSString *> *> *labels;
    static NSUInteger variant;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        variant = POChineseTranslationIndex();
        if (variant == NSNotFound) return;
        labels = @{
            @"Defaults": @[@"恢复默认设置", @"回復預設值"],
            @"Simple floating windows for multitasking on iOS": @[@"简单实用的 iOS 悬浮多任务窗口工具", @"簡單實用的 iOS 浮動多工視窗工具"],
            @"Enable Floating Window": @[@"启用浮窗", @"啟用浮動視窗"],
            @"Quick Switch": @[@"快速切换", @"快速切換"],
            @"App display": @[@"应用显示", @"App 顯示"],
            @"Recents": @[@"最近使用", @"最近使用"],
            @"Favorites": @[@"收藏应用", @"收藏的 App"],
            @"Show %ld app slots": @[@"显示 %ld 个应用槽位", @"顯示 %ld 個 App 欄位"],
            @"Show 1 app slot": @[@"显示 1 个应用槽位", @"顯示 1 個 App 欄位"],
            @"Show %ld recent apps": @[@"显示 %ld 个最近应用", @"顯示 %ld 個最近使用的 App"],
            @"Show 1 recent app": @[@"显示 1 个最近应用", @"顯示 1 個最近使用的 App"],
            @"Select Favorite Apps": @[@"选择收藏应用", @"選取收藏的 App"],
            @"Touch and hold the handle, then slide to select an app.": @[@"长按把手显示菜单，滑动选择应用。", @"長按把手顯示選單，滑動選取 App。"],
            @"Appearance": @[@"外观", @"外觀"],
            @"Hide handle when taking a screenshot": @[@"截图时隐藏把手", @"截圖時隱藏把手"],
            @"Handle size": @[@"把手大小", @"把手大小"],
            @"Hidden portion": @[@"隐藏比例", @"隱藏比例"],
            @"Behavior": @[@"行为", @"行為"],
            @"Handle activation guard": @[@"把手防误触", @"防止誤觸把手"],
            @"Auto-nub handle when inactive": @[@"不活动时自动收起把手", @"閒置時自動收起把手"],
            @"Hide after %ld seconds": @[@"延迟 %ld 秒后收起", @"延遲 %ld 秒後收起"],
            @"Hide after 1 second": @[@"延迟 1 秒后收起", @"延遲 1 秒後收起"],
            @"Left-handed": @[@"左手模式", @"左手模式"],
            @"Landscape and Keyboard": @[@"横屏与键盘", @"橫向與鍵盤"],
            @"When landscape": @[@"横屏时", @"橫向時"],
            @"Rotate": @[@"旋转", @"旋轉"],
            @"Lock": @[@"锁定", @"鎖定"],
            @"Hide": @[@"隐藏", @"隱藏"],
            @"Landscape floating window ratio": @[@"横屏浮窗比例", @"橫向浮動視窗比例"],
            @"Original": @[@"原比例", @"原始比例"],
            @"Keyboard avoiding": @[@"避让键盘", @"避開鍵盤"],
            @"Enlarge keyboard in landscape": @[@"横屏时放大键盘", @"橫向時放大鍵盤"],
            @"Feedback": @[@"操作反馈", @"操作回饋"],
            @"Haptic feedback": @[@"触觉反馈", @"觸覺回饋"],
            @"Sound feedback": @[@"声音反馈", @"聲音回饋"],
            @"App Links": @[@"应用链接", @"App 連結"],
            @"URL routing": @[@"URL 路由", @"URL 路由"],
            @"URL Routing Allowlist": @[@"URL 白名单", @"URL 白名單"],
            @"More Information": @[@"更多信息", @"更多資訊"],
            @"Follow @c1d3rDev (Original Developer)": @[@"关注 @c1d3rDev（原开发者）", @"追蹤 @c1d3rDev（原開發者）"],
            @"mlgm (Current Developer)": @[@"mlgm（当前开发者）", @"mlgm（目前開發者）"],
            @"This version was modified by mlgm based on PullOver Pro.":
                @[@"当前版本由 mlgm 基于 PullOver Pro 进行修改", @"目前版本由 mlgm 基於 PullOver Pro 修改"],
            @"Select Apps": @[@"选择应用", @"選取 App"],
            @"All Apps": @[@"全部应用", @"所有 App"],
            @"Selected": @[@"已选", @"已選"],
            @"Search by name or bundle ID": @[@"搜索应用名称或包名", @"搜尋 App 名稱或套件識別碼"],
            @"Loading apps…": @[@"正在加载应用…", @"正在載入 App…"],
            @"No matching apps": @[@"没有匹配的应用", @"找不到符合的 App"],
            @"No apps selected": @[@"还没有选择应用", @"尚未選取 App"],
            @"Start jinsb to load the app list. Existing selections are kept.": @[@"请先启动 jinsb 以加载应用列表。已有选择会保留。", @"請先啟動 jinsb 以載入 App 列表。已選項目會保留。"],
            @"Showing saved apps. The list updates when jinsb starts.": @[@"正在显示本机缓存，启动 jinsb 后会自动更新。", @"正在顯示本機快取，啟動 jinsb 後會自動更新。"],
            @"Showing saved apps. Pull down to retry the update.": @[@"更新失败，正在显示本机缓存。下拉重试。", @"更新失敗，正在顯示本機快取。下拉重試。"],
            @"Some apps and icons may be missing until jinsb starts.": @[@"启动 jinsb 后才能加载部分应用和图标。", @"啟動 jinsb 後才能載入部分 App 和圖示。"],
            @"App list unavailable. Pull down to retry.": @[@"暂时无法获取应用列表，下拉重试。", @"暫時無法取得 App 列表，下拉重試。"],
            @"Drag to change the order in Quick Switch.": @[@"拖动右侧把手，调整快速切换中的显示顺序。", @"拖移右側把手，調整快速切換中的顯示順序。"],
            @"When URL routing is on, links to selected apps can open in a floating window.":
                @[@"开启 URL 路由后，指向白名单应用的链接可以在浮窗中打开。", @"開啟 URL 路由後，指向白名單 App 的連結可以在浮動視窗中開啟。"]
        };
    });
    return labels[key][variant] ?: T(key);
}

static NSArray<NSDictionary *> *PrefSections(NSArray<NSDictionary *> *schema, BOOL pullOver) {
    NSMutableArray *sections = [NSMutableArray array];
    NSMutableArray *rows = [NSMutableArray array];
    NSMutableArray *notes = [NSMutableArray array];
    for (NSDictionary *row in schema) {
        if (row[@"group"] && (rows.count || notes.count)) {
            [sections addObject:@{@"rows": rows, @"notes": notes}];
            rows = [NSMutableArray array];
            notes = [NSMutableArray array];
        }
        if ([row[@"kind"] integerValue] == PrefNote && !(pullOver && (row[@"poSubtitle"] || row[@"poURL"]))) {
            [notes addObject:pullOver ? PrefUIString(row[@"title"]) : T(row[@"title"])];
        } else {
            [rows addObject:row];
        }
    }
    [sections addObject:@{@"rows": rows, @"notes": notes}];
    return sections;
}

static NSArray<NSString *> *PrefAppIDs(id value) {
    if (![value isKindOfClass:NSString.class]) return @[];
    NSMutableOrderedSet *ids = [NSMutableOrderedSet orderedSet];
    NSCharacterSet *delimiters = [NSCharacterSet characterSetWithCharactersInString:@", \n\t\r"];
    for (NSString *item in [value componentsSeparatedByCharactersInSet:delimiters]) {
        if (item.length) [ids addObject:item];
    }
    return ids.array;
}

static NSArray<NSString *> *PrefSortedApps(NSDictionary<NSString *, NSString *> *names) {
    return [names.allKeys sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
        NSComparisonResult order = [names[a] localizedStandardCompare:names[b]];
        return order == NSOrderedSame ? [a compare:b] : order;
    }];
}

static NSArray<NSString *> *PrefFilteredApps(NSArray<NSString *> *ids, NSDictionary<NSString *, NSString *> *names, NSString *query) {
    if (!query.length) return ids;
    NSMutableArray *filtered = [NSMutableArray array];
    for (NSString *bundleID in ids) {
        if ([names[bundleID] localizedStandardContainsString:query] ||
            [bundleID localizedStandardContainsString:query]) [filtered addObject:bundleID];
    }
    return filtered;
}

static id PrefAppValue(id object, NSString *key) {
    SEL sel = NSSelectorFromString(key);
    if (![object respondsToSelector:sel]) return nil;
    return ((id (*)(id, SEL))objc_msgSend)(object, sel);
}

static BOOL PrefAppFlag(id object, NSString *key) {
    SEL sel = NSSelectorFromString(key);
    return [object respondsToSelector:sel] && ((BOOL (*)(id, SEL))objc_msgSend)(object, sel);
}

static NSArray *PrefInstalledApps(BOOL springBoard) {
    @try {
        id apps;
        if (springBoard) {
            id controller = PrefAppValue(rl_getClass("SBApplicationController"), @"sharedInstance");
            apps = PrefAppValue(controller, @"allApplications");
        } else {
            id workspace = PrefAppValue(NSClassFromString(@"LSApplicationWorkspace"), @"defaultWorkspace");
            apps = PrefAppValue(workspace, @"allInstalledApplications");
            if (![apps count]) apps = PrefAppValue(workspace, @"allApplications");
        }
        if (![apps isKindOfClass:NSArray.class]) apps = PrefAppValue(apps, @"allObjects");
        return [apps isKindOfClass:NSArray.class] ? apps : nil;
    } @catch (__unused NSException *e) {
        return nil;
    }
}

static NSURL *PrefCatalogDirectory(void) {
    NSFileManager *files = NSFileManager.defaultManager;
    NSURL *base = [files URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask
                       appropriateForURL:nil create:YES error:nil];
    NSURL *dir = [base URLByAppendingPathComponent:@"PullOverX/AppCatalog" isDirectory:YES];
    if (!dir || ![files createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil]) return nil;
    if (![dir setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil]) return nil;
    return dir;
}

static BOOL PrefWriteCatalogRecord(NSDictionary *record, NSURL *url) {
    if (!url) return NO;
    NSData *data = [NSPropertyListSerialization dataWithPropertyList:record format:NSPropertyListBinaryFormat_v1_0
                                                            options:0 error:nil];
    return [data writeToURL:url options:NSDataWritingAtomic | NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication error:nil];
}

static BOOL PrefValidBundleID(NSString *identifier) {
    return [identifier isKindOfClass:NSString.class] && identifier.length &&
        [identifier lengthOfBytesUsingEncoding:NSUTF8StringEncoding] <= 245 && ![identifier containsString:@"/"];
}

static NSDictionary *PrefReadCatalog(NSURL *directory) {
    if (!directory) return nil;
    NSDictionary *names = [NSDictionary dictionaryWithContentsOfURL:[directory URLByAppendingPathComponent:@"apps.plist"] error:nil];
    for (NSString *identifier in names) {
        if (!PrefValidBundleID(identifier) || ![names[identifier] isKindOfClass:NSString.class] || ![names[identifier] length]) return nil;
    }
    return names.count ? names : nil;
}

static void PrefStoreCatalog(NSURL *directory, NSDictionary *names) {
    if (!names.count || !PrefWriteCatalogRecord(names, [directory URLByAppendingPathComponent:@"apps.plist"])) return;
    NSFileManager *files = NSFileManager.defaultManager;
    for (NSURL *url in [files contentsOfDirectoryAtURL:directory includingPropertiesForKeys:nil options:0 error:nil]) {
        if ([url.pathExtension isEqual:@"icon"] && !names[url.lastPathComponent.stringByDeletingPathExtension]) {
            [files removeItemAtURL:url error:nil];
        }
    }
}

static NSNotificationName const PrefAppCatalogChanged = @"PullOverX.AppCatalogChanged";

static void PrefReadApp(id app, BOOL springBoard, NSMutableDictionary *names, NSMutableDictionary *versions) {
    @try {
        id info = springBoard ? PrefAppValue(app, @"info") : nil;
        if (springBoard) {
            if (PrefAppFlag(info, @"hasHiddenTag")) return;
        } else {
            NSArray *tags = PrefAppValue(app, @"appTags");
            if ([tags containsObject:@"hidden"] || PrefAppFlag(app, @"isPlaceholder")) return;
            NSString *type = PrefAppValue(app, @"applicationType");
            if (type && ![type isEqual:@"System"] && ![type isEqual:@"User"]) return;
        }
        NSString *bundleID = PrefAppValue(app, @"bundleIdentifier") ?: PrefAppValue(app, @"applicationIdentifier");
        if ((springBoard && rl_as_proxy(bundleID)) || !PrefValidBundleID(bundleID)) return;
        NSString *name = PrefAppValue(app, springBoard ? @"displayName" : @"localizedName");
        if (springBoard && rl_as_proxy(name)) name = nil;
        names[bundleID] = [name isKindOfClass:NSString.class] && name.length ? name : bundleID;
        if (versions) {
            versions[bundleID] = names[bundleID];
            id build = PrefAppValue(info, @"bundleVersion");
            if (!rl_as_proxy(build) && [build isKindOfClass:NSString.class] && [build length]) {
                versions[bundleID] = [NSString stringWithFormat:@"%@|%@", names[bundleID], build];
            }
        }
    } @catch (__unused NSException *e) {}
}

@interface UIImage (PrefAppIcon)
+ (UIImage *)_applicationIconImageForBundleIdentifier:(NSString *)bundleID format:(int)format scale:(CGFloat)scale;
@end

@protocol PrefIconProvider <NSObject>
+ (UIImage *)imageForBundleId:(NSString *)identifier pointSize:(CGFloat)side;
@end

extern NSData *rl_UIImagePNGRepresentation(UIImage *image);

// 复用快速切换的图标，只把 PNG 数据传回设置页。
static NSData *PrefSpringBoardIconData(NSString *bundleID) {
    @try {
        Class<PrefIconProvider> provider = NSClassFromString(@"POApplicationHelper");
        if (![provider respondsToSelector:@selector(imageForBundleId:pointSize:)]) return nil;
        UIImage *icon = [provider imageForBundleId:bundleID pointSize:38];
        if (!icon) return nil;
        NSData *data = rl_UIImagePNGRepresentation(icon);
        return !rl_as_proxy(data) && [data isKindOfClass:NSData.class] ? data : nil;
    } @catch (__unused NSException *e) {
        return nil;
    }
}

// 图标与版本一起原子替换，读取失败时保留上次可用的图标。
static UIImage *PrefAppIcon(NSURL *directory, NSString *bundleID, NSString *version, NSDate *freshSince,
                            CGFloat scale, NSOperation *request, BOOL preload) {
    if (request.cancelled || !PrefValidBundleID(bundleID)) return nil;
    NSURL *url = [directory URLByAppendingPathComponent:[bundleID stringByAppendingString:@".icon"]];
    NSDictionary *record = url ? [NSDictionary dictionaryWithContentsOfURL:url error:nil] : nil;
    NSData *png = record[@"png"];
    UIImage *saved = [png isKindOfClass:NSData.class] && png.length ? [UIImage imageWithData:png scale:scale] : nil;
    NSDate *updated = record[@"updated"];
    BOOL fresh = [record[@"version"] isEqual:version] && [updated isKindOfClass:NSDate.class] &&
                 [updated compare:freshSince] != NSOrderedAscending;
    if (saved && (!version || !g_rl_ready || fresh)) return saved;
    if (version && g_rl_ready && !request.cancelled) {
        __block NSData *data;
        dispatch_sync(rl_tweak_queue(), ^{
            @autoreleasepool {
                if (g_rl_ready && !request.cancelled) data = PrefSpringBoardIconData(bundleID);
            }
        });
        if (request.cancelled) return nil;
        UIImage *icon = data.length ? [UIImage imageWithData:data scale:scale] : nil;
        if (icon) {
            if (data.length <= 512 * 1024) {
                PrefWriteCatalogRecord(@{@"png": data, @"version": version, @"updated": NSDate.date}, url);
            }
            return icon;
        }
    }
    if (saved || request.cancelled) return saved;
    if (preload && !g_rl_ready) return nil;
    @try {
        if (![UIImage respondsToSelector:@selector(_applicationIconImageForBundleIdentifier:format:scale:)]) return nil;
        int format = NSProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26 ? 2 : 0;
        UIImage *icon = [UIImage _applicationIconImageForBundleIdentifier:bundleID format:format scale:scale];
        if (icon && version && !request.cancelled) {
            NSData *data = UIImagePNGRepresentation(icon);
            if (data.length && data.length <= 512 * 1024) {
                PrefWriteCatalogRecord(@{@"png": data, @"version": version, @"updated": NSDate.date}, url);
            }
        }
        return icon;
    } @catch (__unused NSException *e) {
        return nil;
    }
}

@interface PrefAppCatalog : NSObject
@property (nonatomic, readonly) NSDictionary<NSString *, NSString *> *names;
@property (nonatomic, readonly) NSArray<NSString *> *sortedIDs;
@property (nonatomic, readonly) NSCache<NSString *, UIImage *> *icons;
@property (nonatomic, readonly) NSOperationQueue *iconQueue;
@property (nonatomic, readonly) NSURL *directory;
@property (atomic, copy) NSDictionary<NSString *, NSString *> *versions;
@property (nonatomic, readonly) NSDate *freshSince;
@property (nonatomic, readonly) BOOL loading;
@property (nonatomic, readonly) BOOL fromSpringBoard;
@property (nonatomic, readonly) BOOL cached;
+ (instancetype)sharedCatalog;
- (void)loadIfNeeded;
- (void)refresh:(BOOL)force;
@end

@implementation PrefAppCatalog {
    BOOL _startedWithBridge;
}

+ (instancetype)sharedCatalog {
    static PrefAppCatalog *catalog;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ catalog = [PrefAppCatalog new]; });
    return catalog;
}

- (void)resetIcons {
    _icons = [NSCache new];
    _icons.countLimit = 80;
    _icons.totalCostLimit = 6 * 1024 * 1024;
}

- (instancetype)init {
    if ((self = [super init])) {
        [self resetIcons];
        _iconQueue = [NSOperationQueue new];
        _iconQueue.maxConcurrentOperationCount = 1;
        _iconQueue.qualityOfService = NSQualityOfServiceUtility;
    }
    return self;
}

- (void)loadIfNeeded {
    if (!_names.count || (g_rl_ready && !_fromSpringBoard)) [self refresh:NO];
}

- (void)refresh:(BOOL)force {
    if (_loading) return;
    _loading = YES;
    _startedWithBridge = g_rl_ready != 0;
    BOOL restore = !_names.count;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSURL *directory = PrefCatalogDirectory();
        NSDictionary *names = restore ? PrefReadCatalog(directory) : nil;
        NSArray *sorted = names ? PrefSortedApps(names) : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            self->_directory = directory;
            if (names.count) {
                self->_names = names;
                self->_sortedIDs = sorted;
                self->_cached = YES;
            }
            if (g_rl_ready) {
                self->_startedWithBridge = YES;
                self->_freshSince = force ? NSDate.date : [NSDate dateWithTimeIntervalSinceNow:-86400];
                if (names.count) [self notifyPicker];
                dispatch_async(rl_tweak_queue(), ^{
                    NSArray *apps = g_rl_ready ? PrefInstalledApps(YES) : nil;
                    [self readBatch:apps start:0 names:[NSMutableDictionary dictionary] versions:[NSMutableDictionary dictionary]];
                });
            } else if (self->_names.count) {
                self->_loading = NO;
                [self notifyPicker];
            } else {
                [self loadLocalApps];
            }
        });
    });
}

// 分批读取，避免长时间占用手势回调所在的串行队列。
- (void)readBatch:(NSArray *)apps start:(NSUInteger)start names:(NSMutableDictionary *)names versions:(NSMutableDictionary *)versions {
    NSUInteger end = MIN(start + 8, apps.count);
    for (NSUInteger i = start; i < end && g_rl_ready; i++) {
        @autoreleasepool { PrefReadApp(apps[i], YES, names, versions); }
    }
    if (!g_rl_ready || (!names.count && end == apps.count)) {
        [self loadLocalApps];
    } else if (end < apps.count) {
        dispatch_async(rl_tweak_queue(), ^{ [self readBatch:apps start:end names:names versions:versions]; });
    } else {
        [self publish:names versions:versions];
    }
}

- (void)loadLocalApps {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSMutableDictionary *names = [NSMutableDictionary dictionary];
        for (id app in PrefInstalledApps(NO)) {
            @autoreleasepool { PrefReadApp(app, NO, names, nil); }
        }
        [self publish:names versions:nil];
    });
}

- (void)publish:(NSDictionary *)names versions:(NSDictionary *)versions {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSArray *sorted = PrefSortedApps(names);
        dispatch_async(dispatch_get_main_queue(), ^{
            self->_loading = NO;
            if (!self->_startedWithBridge && g_rl_ready) {
                [self refresh:NO];
                return;
            }
            if (versions.count && g_rl_ready) {
                self->_fromSpringBoard = YES;
                self->_cached = NO;
                self->_names = names;
                self->_sortedIDs = sorted;
                self.versions = versions;
                [self saveAndPreload];
            } else if (!self->_names.count && !versions) {
                self->_names = names;
                self->_sortedIDs = sorted;
            }
            [self notifyPicker];
        });
    });
}

- (void)notifyPicker {
    [NSNotificationCenter.defaultCenter postNotificationName:PrefAppCatalogChanged object:self];
}

// 先保存目录，后台每次只排一个图标任务。
- (void)saveAndPreload {
    [_iconQueue cancelAllOperations];
    [self resetIcons];
    NSURL *directory = _directory;
    if (!directory) return;
    NSDictionary *names = _names;
    NSDictionary *versions = self.versions;
    NSDate *freshSince = _freshSince;
    CGFloat scale = UIScreen.mainScreen.scale;
    NSEnumerator *identifiers = _sortedIDs.objectEnumerator;
    NSBlockOperation *save = [NSBlockOperation blockOperationWithBlock:^{
        PrefStoreCatalog(directory, names);
        [self preload:identifiers directory:directory versions:versions since:freshSince scale:scale];
    }];
    save.queuePriority = NSOperationQueuePriorityVeryHigh;
    [_iconQueue addOperation:save];
}

- (void)preload:(NSEnumerator *)identifiers directory:(NSURL *)directory versions:(NSDictionary *)versions
          since:(NSDate *)since scale:(CGFloat)scale {
    if (!g_rl_ready || self.versions != versions) return;
    NSString *identifier = identifiers.nextObject;
    if (!identifier) return;
    NSBlockOperation *job = [NSBlockOperation new];
    job.queuePriority = NSOperationQueuePriorityLow;
    __weak NSOperation *weakJob = job;
    [job addExecutionBlock:^{
        if (self.versions != versions || !g_rl_ready) return;
        @autoreleasepool {
            PrefAppIcon(directory, identifier, versions[identifier], since, scale, weakJob, YES);
        }
        [self preload:identifiers directory:directory versions:versions since:since scale:scale];
    }];
    [_iconQueue addOperation:job];
}
@end

void PORefreshAppCatalog(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (g_rl_ready) [[PrefAppCatalog sharedCatalog] loadIfNeeded];
    });
}

@interface PrefAppCell : UITableViewCell
@property (nonatomic, strong) NSOperation *iconRequest;
@property (nonatomic, copy) NSString *bundleID;
@end

@implementation PrefAppCell
- (void)prepareForReuse {
    [super prepareForReuse];
    [self.iconRequest cancel];
    self.iconRequest = nil;
    self.bundleID = nil;
}
@end

@interface PrefAppPicker : UIViewController <UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate>
@end

@implementation PrefAppPicker {
    NSArray<NSString *> *_original;
    NSMutableOrderedSet<NSString *> *_selection;
    BOOL _ordered;
    void (^_save)(NSString *);
    UISearchBar *_search;
    UISegmentedControl *_tabs;
    UITableView *_table;
    UILabel *_status;
    PrefAppCatalog *_catalog;
    NSArray<NSString *> *_visibleIDs;
}

- (instancetype)initWithRow:(NSDictionary *)row value:(id)value catalog:(PrefAppCatalog *)catalog save:(void (^)(NSString *))save {
    if ((self = [super initWithNibName:nil bundle:nil])) {
        self.title = PrefUIString(row[@"title"]);
        _original = PrefAppIDs(value);
        _catalog = catalog;
        _selection = [NSMutableOrderedSet orderedSetWithArray:_original];
        _ordered = [row[@"ordered"] boolValue];
        _save = [save copy];
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemCancel target:self action:@selector(cancel)];
    self.navigationItem.rightBarButtonItem = [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemDone target:self action:@selector(done)];
    self.view.backgroundColor = UIColor.systemGroupedBackgroundColor;

    _search = [UISearchBar new];
    _search.searchBarStyle = UISearchBarStyleMinimal;
    _search.placeholder = PrefUIString(@"Search by name or bundle ID");
    _search.autocapitalizationType = UITextAutocapitalizationTypeNone;
    _search.autocorrectionType = UITextAutocorrectionTypeNo;
    _search.delegate = self;
    _tabs = [[UISegmentedControl alloc] initWithItems:@[PrefUIString(@"All Apps"), PrefUIString(@"Selected")]];
    _tabs.selectedSegmentIndex = 0;
    [_tabs addTarget:self action:@selector(switchTab) forControlEvents:UIControlEventValueChanged];

    _table = [[UITableView alloc] initWithFrame:CGRectZero style:UITableViewStyleInsetGrouped];
    [_table registerClass:PrefAppCell.class forCellReuseIdentifier:@"app"];
    _table.dataSource = self;
    _table.delegate = self;
    _table.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    _table.refreshControl = [UIRefreshControl new];
    [_table.refreshControl addTarget:self action:@selector(loadApps) forControlEvents:UIControlEventValueChanged];
    _status = [UILabel new];
    _status.font = [UIFont preferredFontForTextStyle:UIFontTextStyleBody];
    _status.adjustsFontForContentSizeCategory = YES;
    _status.textColor = UIColor.secondaryLabelColor;
    _status.textAlignment = NSTextAlignmentCenter;
    _status.numberOfLines = 0;
    _table.backgroundView = _status;

    for (UIView *view in @[_search, _tabs, _table]) {
        view.translatesAutoresizingMaskIntoConstraints = NO;
        [self.view addSubview:view];
    }
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    UILayoutGuide *margins = self.view.layoutMarginsGuide;
    [NSLayoutConstraint activateConstraints:@[
        [_search.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [_search.heightAnchor constraintEqualToConstant:56],
        [_search.leadingAnchor constraintEqualToAnchor:margins.leadingAnchor constant:-8],
        [_search.trailingAnchor constraintEqualToAnchor:margins.trailingAnchor constant:8],
        [_tabs.topAnchor constraintEqualToAnchor:_search.bottomAnchor constant:4],
        [_tabs.leadingAnchor constraintEqualToAnchor:margins.leadingAnchor],
        [_tabs.trailingAnchor constraintEqualToAnchor:margins.trailingAnchor],
        [_table.topAnchor constraintEqualToAnchor:_tabs.bottomAnchor constant:4],
        [_table.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [_table.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [_table.bottomAnchor constraintEqualToAnchor:self.view.keyboardLayoutGuide.topAnchor]
    ]];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(catalogChanged:) name:PrefAppCatalogChanged object:_catalog];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(becameActive:) name:UIApplicationDidBecomeActiveNotification object:nil];
    [_catalog loadIfNeeded];
    [self reloadList];
}

- (void)becameActive:(NSNotification *)notification {
    if (self.viewIfLoaded.window) [_catalog loadIfNeeded];
}

- (void)catalogChanged:(NSNotification *)notification {
    if (!_catalog.loading) [_table.refreshControl endRefreshing];
    if (_table.editing) [_table reconfigureRowsAtIndexPaths:_table.indexPathsForVisibleRows ?: @[]];
    else [self reloadList];
}

- (void)cancel { [self dismissViewControllerAnimated:YES completion:nil]; }

- (void)done {
    if (![_original isEqualToArray:_selection.array]) {
        _save(_selection.count ? [_selection.array componentsJoinedByString:@","] : nil);
    }
    [self dismissViewControllerAnimated:YES completion:nil];
}

- (void)loadApps {
    [_catalog refresh:YES];
    [self reloadList];
}

- (void)switchTab {
    [_search resignFirstResponder];
    _search.text = @"";
    [self reloadList];
    [_table setContentOffset:CGPointMake(0, -_table.adjustedContentInset.top) animated:NO];
}

- (void)searchBar:(UISearchBar *)searchBar textDidChange:(NSString *)text { [self reloadList]; }
- (void)searchBarSearchButtonClicked:(UISearchBar *)searchBar { [searchBar resignFirstResponder]; }

- (void)updateCount {
    NSString *label = [NSString stringWithFormat:@"%@ (%lu)", PrefUIString(@"Selected"), (unsigned long)_selection.count];
    [_tabs setTitle:label forSegmentAtIndex:1];
    self.navigationController.modalInPresentation = ![_original isEqualToArray:_selection.array];
}

- (void)reloadList {
    [self updateCount];
    BOOL selected = _tabs.selectedSegmentIndex == 1;
    NSString *query = [_search.text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    _table.editing = selected && _ordered && !query.length;
    _visibleIDs = PrefFilteredApps(selected ? _selection.array : _catalog.sortedIDs, _catalog.names, query);
    if (_visibleIDs.count) _status.text = nil;
    else if (selected && !_selection.count) _status.text = PrefUIString(@"No apps selected");
    else if (!selected && !_catalog.sortedIDs.count) {
        if (_catalog.loading) _status.text = PrefUIString(@"Loading apps…");
        else _status.text = PrefUIString(g_rl_ready ? @"App list unavailable. Pull down to retry." : @"Start jinsb to load the app list. Existing selections are kept.");
    } else _status.text = PrefUIString(@"No matching apps");
    [_table reloadData];
}

- (NSInteger)tableView:(UITableView *)table numberOfRowsInSection:(NSInteger)section { return _visibleIDs.count; }

- (NSString *)tableView:(UITableView *)table titleForHeaderInSection:(NSInteger)section {
    if (!_visibleIDs.count || _tabs.selectedSegmentIndex != 0) return nil;
    if (_catalog.cached && !_catalog.loading) return PrefUIString(g_rl_ready
        ? @"Showing saved apps. Pull down to retry the update." : @"Showing saved apps. The list updates when jinsb starts.");
    return g_rl_ready ? nil : PrefUIString(@"Some apps and icons may be missing until jinsb starts.");
}

- (NSString *)tableView:(UITableView *)table titleForFooterInSection:(NSInteger)section {
    return table.editing && _visibleIDs.count > 1 ? PrefUIString(@"Drag to change the order in Quick Switch.") : nil;
}

- (UITableViewCell *)tableView:(UITableView *)table cellForRowAtIndexPath:(NSIndexPath *)indexPath {
    PrefAppCell *cell = [table dequeueReusableCellWithIdentifier:@"app" forIndexPath:indexPath];
    [cell.iconRequest cancel];
    NSString *bundleID = _visibleIDs[indexPath.row];
    NSString *name = _catalog.names[bundleID] ?: bundleID;
    UIListContentConfiguration *content = [UIListContentConfiguration subtitleCellConfiguration];
    content.text = name;
    content.secondaryText = [name isEqualToString:bundleID] ? nil : bundleID;
    content.secondaryTextProperties.color = UIColor.secondaryLabelColor;
    content.secondaryTextProperties.numberOfLines = 1;
    content.secondaryTextProperties.lineBreakMode = NSLineBreakByTruncatingMiddle;
    UIImage *icon = [_catalog.icons objectForKey:bundleID];
    content.image = icon ?: [UIImage systemImageNamed:@"app.fill"];
    content.imageProperties.reservedLayoutSize = CGSizeMake(38, 38);
    content.imageProperties.maximumSize = CGSizeMake(38, 38);
    content.imageProperties.cornerRadius = 8;
    cell.bundleID = bundleID;
    cell.contentConfiguration = content;
    cell.accessoryType = [_selection containsObject:bundleID] ? UITableViewCellAccessoryCheckmark : UITableViewCellAccessoryNone;
    cell.showsReorderControl = table.editing;

    if (!icon && cell.window) [self loadIconForCell:cell];
    return cell;
}

- (void)tableView:(UITableView *)table willDisplayCell:(UITableViewCell *)cell forRowAtIndexPath:(NSIndexPath *)indexPath {
    [self loadIconForCell:(PrefAppCell *)cell];
}

- (void)tableView:(UITableView *)table didEndDisplayingCell:(UITableViewCell *)cell forRowAtIndexPath:(NSIndexPath *)indexPath {
    PrefAppCell *appCell = (PrefAppCell *)cell;
    [appCell.iconRequest cancel];
    appCell.iconRequest = nil;
}

- (void)loadIconForCell:(PrefAppCell *)cell {
    NSString *bundleID = cell.bundleID;
    NSCache *icons = _catalog.icons;
    UIImage *cached = [icons objectForKey:bundleID];
    if (cached) {
        UIListContentConfiguration *content = (id)cell.contentConfiguration;
        if (content.image != cached) {
            content.image = cached;
            cell.contentConfiguration = content;
        }
        return;
    }
    if (cell.iconRequest && !cell.iconRequest.cancelled) return;
    CGFloat scale = self.traitCollection.displayScale;
    NSURL *directory = _catalog.directory;
    NSString *version = _catalog.versions[bundleID];
    NSDate *freshSince = _catalog.freshSince;
    __weak PrefAppCell *weakCell = cell;
    NSBlockOperation *request = [NSBlockOperation new];
    request.queuePriority = NSOperationQueuePriorityHigh;
    request.qualityOfService = NSQualityOfServiceUserInitiated;
    __weak NSOperation *weakRequest = request;
    [request addExecutionBlock:^{
        @autoreleasepool {
            UIImage *image = [icons objectForKey:bundleID] ?: PrefAppIcon(directory, bundleID, version, freshSince, scale, weakRequest, NO);
            if (!image || weakRequest.cancelled) return;
            UIImage *prepared = [image imageByPreparingForDisplay] ?: image;
            NSUInteger cost = prepared.CGImage ? CGImageGetBytesPerRow(prepared.CGImage) * CGImageGetHeight(prepared.CGImage) : 0;
            [icons setObject:prepared forKey:bundleID cost:cost];
            dispatch_async(dispatch_get_main_queue(), ^{
                PrefAppCell *target = weakCell;
                if (!weakRequest || weakRequest.cancelled || target.iconRequest != weakRequest ||
                    ![target.bundleID isEqualToString:bundleID]) return;
                UIListContentConfiguration *content = (id)target.contentConfiguration;
                content.image = prepared;
                target.contentConfiguration = content;
                target.iconRequest = nil;
            });
        }
    }];
    cell.iconRequest = request;
    [_catalog.iconQueue addOperation:request];
}

- (void)tableView:(UITableView *)table didSelectRowAtIndexPath:(NSIndexPath *)indexPath {
    [table deselectRowAtIndexPath:indexPath animated:YES];
    NSString *bundleID = _visibleIDs[indexPath.row];
    if ([_selection containsObject:bundleID]) [_selection removeObject:bundleID];
    else [_selection addObject:bundleID];
    if (_tabs.selectedSegmentIndex == 1) {
        [self reloadList];
    } else {
        [self updateCount];
        [table cellForRowAtIndexPath:indexPath].accessoryType = [_selection containsObject:bundleID] ? UITableViewCellAccessoryCheckmark : UITableViewCellAccessoryNone;
    }
}

- (BOOL)tableView:(UITableView *)table canEditRowAtIndexPath:(NSIndexPath *)indexPath { return table.editing; }
- (BOOL)tableView:(UITableView *)table canMoveRowAtIndexPath:(NSIndexPath *)indexPath { return table.editing; }

- (void)tableView:(UITableView *)table commitEditingStyle:(UITableViewCellEditingStyle)style forRowAtIndexPath:(NSIndexPath *)indexPath {
    if (style != UITableViewCellEditingStyleDelete) return;
    [_selection removeObject:_visibleIDs[indexPath.row]];
    [self reloadList];
}

- (void)tableView:(UITableView *)table moveRowAtIndexPath:(NSIndexPath *)from toIndexPath:(NSIndexPath *)to {
    [_selection moveObjectsAtIndexes:[NSIndexSet indexSetWithIndex:from.row] toIndex:to.row];
    _visibleIDs = _selection.array;
    [self updateCount];
}
@end

static UIImage *POSettingsIcon(void) {
    static UIImage *icon;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(45, 45)];
        icon = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
            [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(0, 0, 45, 45) cornerRadius:10] addClip];
            const CGFloat colors[] = {0.94,0.98,1,1, 0.48,0.81,1,1, 0.70,0.63,1,1, 1,0.55,0.85,1};
            CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
            CGGradientRef gradient = CGGradientCreateWithColorComponents(space, colors, NULL, 4);
            CGContextDrawLinearGradient(context.CGContext, gradient, CGPointMake(10, 0), CGPointMake(32, 45),
                                        kCGGradientDrawsBeforeStartLocation | kCGGradientDrawsAfterEndLocation);
            CGGradientRelease(gradient);
            CGColorSpaceRelease(space);
            [[UIColor colorWithWhite:1 alpha:0.32] setFill];
            [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(31, 0, 14, 45) cornerRadius:6] fill];
            for (NSInteger i = 0; i < 4; i++)
                [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(34.5, 5.5 + i * 9, 7, 7) cornerRadius:2.5] fill];
            UIBezierPath *arrow = [UIBezierPath bezierPath];
            [arrow moveToPoint:CGPointMake(26, 9.5)];
            [arrow addLineToPoint:CGPointMake(7.5, 22.5)];
            [arrow addLineToPoint:CGPointMake(26, 36)];
            arrow.lineWidth = 1.4;
            arrow.lineCapStyle = kCGLineCapRound;
            arrow.lineJoinStyle = kCGLineJoinRound;
            [[UIColor colorWithWhite:1 alpha:0.72] setStroke];
            [arrow stroke];
        }];
    });
    return icon;
}

static UITableViewCell *POInfoCell(NSDictionary *row, CGFloat displayScale) {
    UITableViewCell *cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleSubtitle reuseIdentifier:nil];
    BOOL link = row[@"poURL"] != nil;
    UIListContentConfiguration *content = link ? [UIListContentConfiguration cellConfiguration] : [UIListContentConfiguration subtitleCellConfiguration];
    content.text = PrefUIString(row[@"title"]);
    content.textProperties.numberOfLines = 0;
    if (link) {
        content.image = PODeveloperAvatar(row[@"poAvatar"], displayScale);
        content.imageToTextPadding = 12;
        content.imageProperties.maximumSize = CGSizeMake(30, 30);
        content.imageProperties.reservedLayoutSize = CGSizeMake(30, 30);
        content.imageProperties.cornerRadius = 15;
        content.textProperties.font = [UIFont preferredFontForTextStyle:UIFontTextStyleCallout];
        content.textProperties.color = UIColor.linkColor;
        UIImageView *browser = [[UIImageView alloc] initWithImage:[UIImage systemImageNamed:@"safari"]];
        browser.tintColor = UIColor.tertiaryLabelColor;
        cell.accessoryView = browser;
        cell.accessibilityTraits |= UIAccessibilityTraitLink;
    } else {
        cell.selectionStyle = UITableViewCellSelectionStyleNone;
        content.secondaryText = PrefUIString(row[@"poSubtitle"]);
        content.secondaryTextProperties.numberOfLines = 0;
        content.secondaryTextProperties.color = UIColor.secondaryLabelColor;
        content.textToSecondaryTextVerticalPadding = 4;
        content.image = POSettingsIcon();
        content.imageToTextPadding = 13;
        content.directionalLayoutMargins = NSDirectionalEdgeInsetsMake(20, 16, 20, 16);
        content.textProperties.font = [[UIFontMetrics metricsForTextStyle:UIFontTextStyleTitle2] scaledFontForFont:[UIFont systemFontOfSize:21 weight:UIFontWeightSemibold]];
        content.secondaryTextProperties.font = [UIFont preferredFontForTextStyle:UIFontTextStyleCaption1];
        cell.separatorInset = UIEdgeInsetsMake(0, 16, 0, 16);
        cell.accessibilityTraits |= UIAccessibilityTraitHeader;
    }
    cell.contentConfiguration = content;
    return cell;
}

static NSString *POCountTitle(NSString *key, NSInteger count) {
    if ([key isEqualToString:@"quickSwitchAppSlots"])
        return count == 1 ? PrefUIString(@"Show 1 app slot") : [NSString localizedStringWithFormat:PrefUIString(@"Show %ld app slots"), (long)count];
    if ([key isEqualToString:@"recentAppsCount"])
        return count == 1 ? PrefUIString(@"Show 1 recent app") : [NSString localizedStringWithFormat:PrefUIString(@"Show %ld recent apps"), (long)count];
    return count == 1 ? PrefUIString(@"Hide after 1 second") : [NSString localizedStringWithFormat:PrefUIString(@"Hide after %ld seconds"), (long)count];
}

static void POSetCellTitle(UITableViewCell *cell, NSString *title) {
    UIListContentConfiguration *content = [UIListContentConfiguration cellConfiguration];
    content.text = title;
    content.textProperties.numberOfLines = 0;
    cell.contentConfiguration = content;
}

static UIStepper *POCountControl(NSDictionary *row, NSNumber *value, UITableViewCell *cell) {
    NSString *key = row[@"key"];
    UIStepper *control = [UIStepper new];
    control.minimumValue = [row[@"min"] doubleValue];
    control.maximumValue = [row[@"max"] doubleValue];
    control.stepValue = [row[@"step"] doubleValue];
    control.value = value.doubleValue;
    POSetCellTitle(cell, POCountTitle(key, (NSInteger)control.value));
    __weak UITableViewCell *weakCell = cell;
    [control addAction:[UIAction actionWithHandler:^(UIAction *action) {
        NSInteger count = (NSInteger)((UIStepper *)action.sender).value;
        POSetCellTitle(weakCell, POCountTitle(key, count));
        prefs_set(@"PullOverX", key, @(count));
    }] forControlEvents:UIControlEventValueChanged];
    return control;
}

static UISegmentedControl *POAppDisplayControl(NSArray<NSString *> *options, NSString *value) {
    UISegmentedControl *control = [[UISegmentedControl alloc] initWithItems:@[PrefUIString(@"Recents"), PrefUIString(@"Favorites")]];
    NSUInteger index = [options indexOfObject:value];
    control.selectedSegmentIndex = index == NSNotFound ? UISegmentedControlNoSegment : (NSInteger)index;
    [control addAction:[UIAction actionWithHandler:^(UIAction *action) {
        NSInteger selected = ((UISegmentedControl *)action.sender).selectedSegmentIndex;
        if ((NSUInteger)selected < options.count) prefs_set(@"PullOverX", @"style", options[selected]);
    }] forControlEvents:UIControlEventValueChanged];
    [control sizeToFit];
    return control;
}

// ---------------- one tweak's settings ----------------
@interface TweakPrefsViewController () <UITextFieldDelegate>
@property (nonatomic, copy) NSString *tweak;
@end

@implementation TweakPrefsViewController {
    NSArray<NSDictionary *> *_sections;
    PrefAppCatalog *_catalog;
    BOOL _pullOver;
}
- (instancetype)initWithTweak:(NSString *)tweak {
    if ((self = [super initWithStyle:UITableViewStyleInsetGrouped])) {
        _tweak = [tweak copy];
        _pullOver = [tweak isEqualToString:@"PullOverX"];
        _sections = PrefSections(prefs_schema(tweak), _pullOver);
        self.title = _pullOver ? @"PullOver X" : tweak;
    }
    return self;
}
- (void)viewDidLoad {
    [super viewDidLoad];
    self.tableView.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    if (_pullOver) {
        self.navigationItem.largeTitleDisplayMode = UINavigationItemLargeTitleDisplayModeNever;
        self.tableView.rowHeight = UITableViewAutomaticDimension;
        self.tableView.estimatedRowHeight = 52;
    }
    NSString *defaultsTitle = _pullOver ? PrefUIString(@"Defaults") : T(@"Defaults");
    self.navigationItem.rightBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:defaultsTitle style:UIBarButtonItemStylePlain target:self action:@selector(defaults)];
}
- (void)defaults { [self.view endEditing:YES]; prefs_reset(_tweak); [self.tableView reloadData]; }
- (void)traitCollectionDidChange:(UITraitCollection *)previous {
    [super traitCollectionDidChange:previous];
    if (_pullOver && previous && self.isViewLoaded &&
        ![previous.preferredContentSizeCategory isEqualToString:self.traitCollection.preferredContentSizeCategory]) {
        [self.tableView reloadData];
    }
}
- (NSInteger)numberOfSectionsInTableView:(UITableView *)tv { return _sections.count; }
- (NSInteger)tableView:(UITableView *)tv numberOfRowsInSection:(NSInteger)s { return [_sections[s][@"rows"] count]; }
- (NSString *)tableView:(UITableView *)tv titleForHeaderInSection:(NSInteger)s {
    NSString *title = [_sections[s][@"rows"] firstObject][@"group"];
    return title ? (_pullOver ? PrefUIString(title) : T(title)) : nil;
}
- (NSString *)tableView:(UITableView *)tv titleForFooterInSection:(NSInteger)s {
    return [_sections[s][@"notes"] componentsJoinedByString:@"\n"];
}
- (void)tableView:(UITableView *)tv didSelectRowAtIndexPath:(NSIndexPath *)ip {
    [tv deselectRowAtIndexPath:ip animated:YES];
    NSDictionary *row = _sections[ip.section][@"rows"][ip.row];
    if (_pullOver && row[@"poURL"]) {
        [UIApplication.sharedApplication openURL:[NSURL URLWithString:row[@"poURL"]] options:@{} completionHandler:nil];
        return;
    }
    if (![row[@"appPicker"] boolValue]) return;
    [self.view endEditing:YES];
    NSString *tweak = _tweak, *key = row[@"key"];
    __weak typeof(self) weakSelf = self;
    if (!_catalog) _catalog = [PrefAppCatalog sharedCatalog];
    PrefAppPicker *picker = [[PrefAppPicker alloc] initWithRow:row value:prefs_get(tweak, key) catalog:_catalog save:^(NSString *value) {
        prefs_set(tweak, key, value);
        [weakSelf.tableView reloadRowsAtIndexPaths:@[ip] withRowAnimation:UITableViewRowAnimationNone];
    }];
    UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:picker];
    nav.modalPresentationStyle = UIModalPresentationFormSheet;
    [self presentViewController:nav animated:YES completion:nil];
}
static NSString *number_text(double v, double step, BOOL percent) {
    if (percent) return [NSString stringWithFormat:@"%.0f%%", v];
    return step >= 1 ? [NSString stringWithFormat:@"%.0f", v] : [NSString stringWithFormat:@"%.1f", v];
}
- (UITableViewCell *)tableView:(UITableView *)tv cellForRowAtIndexPath:(NSIndexPath *)ip {
    NSDictionary *r = _sections[ip.section][@"rows"][ip.row];
    if (_pullOver && [r[@"kind"] integerValue] == PrefNote) return POInfoCell(r, tv.traitCollection.displayScale);
    NSString *key = r[@"key"]; PrefKind kind = [r[@"kind"] integerValue]; id value = prefs_get(_tweak, key);
    if ([r[@"appPicker"] boolValue]) {
        UITableViewCell *cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleValue1 reuseIdentifier:nil];
        NSUInteger count = PrefAppIDs(value).count;
        UIListContentConfiguration *content = [UIListContentConfiguration valueCellConfiguration];
        content.text = PrefUIString(r[@"title"]);
        if (count) content.secondaryText = [NSNumberFormatter localizedStringFromNumber:@(count) numberStyle:NSNumberFormatterDecimalStyle];
        else if (![r[@"ordered"] boolValue]) content.secondaryText = PrefUIString(@"Select Apps");
        cell.contentConfiguration = content;
        cell.accessoryType = UITableViewCellAccessoryDisclosureIndicator;
        return cell;
    }
    UITableViewCell *cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleDefault reuseIdentifier:nil];
    NSString *titleText = _pullOver ? PrefUIString(r[@"title"]) : T(r[@"title"]);
    cell.selectionStyle = UITableViewCellSelectionStyleNone;
    if (_pullOver) {
        if (kind != PrefSlider) POSetCellTitle(cell, titleText);
    } else {
        cell.textLabel.text = titleText;
        cell.textLabel.numberOfLines = 0;
    }
    __weak typeof(self) me = self; NSString *tweak = _tweak;
    if (_pullOver && [key isEqualToString:@"style"]) {
        cell.accessoryView = POAppDisplayControl(r[@"options"], value);
    } else if (_pullOver && ([key isEqualToString:@"quickSwitchAppSlots"] || [key isEqualToString:@"recentAppsCount"] || [key isEqualToString:@"autoNub-time"])) {
        cell.accessoryView = POCountControl(r, value, cell);
    } else if (kind == PrefSwitch) {
        UISwitch *sw = [UISwitch new]; sw.on = [value boolValue];
        [sw addAction:[UIAction actionWithHandler:^(UIAction *a) { prefs_set(tweak, key, @(((UISwitch *)a.sender).on)); }] forControlEvents:UIControlEventValueChanged];
        cell.accessoryView = sw;
    } else if (kind == PrefSlider) {
        double lo = [r[@"min"] doubleValue], hi = [r[@"max"] doubleValue], step = [r[@"step"] doubleValue] ?: 1;
        BOOL pullOver = _pullOver;
        BOOL percent = pullOver && [key isEqualToString:@"nubHiddenPercentage"];
        if (!_pullOver) cell.textLabel.text = nil;
        UILabel *title = [UILabel new], *shown = [UILabel new]; UISlider *slider = [UISlider new];
        title.text = titleText; title.numberOfLines = 0;
        title.font = [UIFont preferredFontForTextStyle:UIFontTextStyleBody compatibleWithTraitCollection:tv.traitCollection];
        shown.text = number_text([value doubleValue], step, percent); shown.textColor = _pullOver ? UIColor.labelColor : UIColor.secondaryLabelColor;
        shown.font = [UIFont monospacedDigitSystemFontOfSize:_pullOver ? title.font.pointSize : 17 weight:UIFontWeightRegular];
        [shown setContentHuggingPriority:_pullOver ? UILayoutPriorityDefaultHigh : UILayoutPriorityRequired forAxis:UILayoutConstraintAxisHorizontal];
        if (_pullOver) [shown setContentCompressionResistancePriority:UILayoutPriorityRequired forAxis:UILayoutConstraintAxisHorizontal];
        slider.minimumValue = lo; slider.maximumValue = hi; slider.value = [value doubleValue];
        if (_pullOver) { slider.accessibilityLabel = titleText; slider.accessibilityValue = shown.text; }
        [slider addAction:[UIAction actionWithHandler:^(UIAction *a) { UISlider *s = a.sender; double v = round(s.value / step) * step; v = MIN(hi, MAX(lo, v));
            if (fabs(v - [prefs_get(tweak, key) doubleValue]) < 1e-6) return;
            shown.text = number_text(v, step, percent);
            if (pullOver) s.accessibilityValue = shown.text;
            prefs_set(tweak, key, @(v));
        }] forControlEvents:UIControlEventValueChanged];
        [slider addAction:[UIAction actionWithHandler:^(UIAction *a) { UISlider *s = a.sender; [s setValue:[prefs_get(tweak, key) doubleValue] animated:YES]; }] forControlEvents:UIControlEventTouchUpInside | UIControlEventTouchUpOutside];
        UIStackView *all;
        BOOL compact = pullOver && CGRectGetWidth(tv.bounds) >= 350 &&
            UIContentSizeCategoryCompareToCategory(tv.traitCollection.preferredContentSizeCategory, UIContentSizeCategoryExtraExtraLarge) != NSOrderedDescending;
        if (compact) {
            all = [[UIStackView alloc] initWithArrangedSubviews:@[title, slider, shown]];
            all.alignment = UIStackViewAlignmentCenter;
            all.spacing = 12;
            [title.widthAnchor constraintGreaterThanOrEqualToConstant:88].active = YES;
            NSLayoutConstraint *track = [slider.widthAnchor constraintGreaterThanOrEqualToConstant:90];
            track.priority = UILayoutPriorityDefaultHigh;
            track.active = YES;
            [shown.widthAnchor constraintGreaterThanOrEqualToConstant:46].active = YES;
            shown.textAlignment = tv.effectiveUserInterfaceLayoutDirection == UIUserInterfaceLayoutDirectionRightToLeft ? NSTextAlignmentLeft : NSTextAlignmentRight;
        } else {
            UIStackView *top = [[UIStackView alloc] initWithArrangedSubviews:@[title, shown]]; top.spacing = 8;
            all = [[UIStackView alloc] initWithArrangedSubviews:@[top, slider]]; all.axis = UILayoutConstraintAxisVertical; all.spacing = 6;
        }
        all.translatesAutoresizingMaskIntoConstraints = NO;
        [cell.contentView addSubview:all]; UILayoutGuide *g = cell.contentView.layoutMarginsGuide;
        [NSLayoutConstraint activateConstraints:@[[all.topAnchor constraintEqualToAnchor:compact ? cell.contentView.topAnchor : g.topAnchor constant:compact ? 8.5 : 2],
            [all.bottomAnchor constraintEqualToAnchor:compact ? cell.contentView.bottomAnchor : g.bottomAnchor constant:compact ? -8.5 : -2],
            [all.leadingAnchor constraintEqualToAnchor:g.leadingAnchor], [all.trailingAnchor constraintEqualToAnchor:g.trailingAnchor]]];
    } else if (kind == PrefText) {
        UITextField *field = [[UITextField alloc] initWithFrame:CGRectMake(0, 0, 190, 34)]; field.text = [value description]; field.placeholder = [r[@"default"] description];
        field.textAlignment = NSTextAlignmentRight; field.autocorrectionType = UITextAutocorrectionTypeNo; field.autocapitalizationType = UITextAutocapitalizationTypeNone; field.spellCheckingType = UITextSpellCheckingTypeNo;
        field.returnKeyType = UIReturnKeyDone; field.clearButtonMode = UITextFieldViewModeWhileEditing; field.delegate = self; field.textColor = UIColor.secondaryLabelColor;
        [field addAction:[UIAction actionWithHandler:^(UIAction *a) { UITextField *f = a.sender; prefs_set(tweak, key, f.text.length ? f.text : nil); if (!f.text.length) f.text = [prefs_get(tweak, key) description]; }] forControlEvents:UIControlEventEditingDidEnd];
        cell.accessoryView = field;
    } else if (kind == PrefChoice) {
        // a pop-up button: the options as a menu, the chosen one as its title
        NSMutableArray *items = [NSMutableArray array]; NSString *now = [value description];
        UIButtonConfiguration *conf = [UIButtonConfiguration plainButtonConfiguration]; conf.contentInsets = NSDirectionalEdgeInsetsMake(6, 6, 6, 0);
        UIButton *button = [UIButton buttonWithConfiguration:conf primaryAction:nil];
        for (NSString *option in r[@"options"]) { UIAction *a = [UIAction actionWithTitle:_pullOver ? PrefUIString(option) : T(option) image:nil identifier:nil handler:^(UIAction *act) { prefs_set(tweak, key, option); [me.tableView reloadData]; }];
            a.state = [option isEqualToString:now] ? UIMenuElementStateOn : UIMenuElementStateOff; [items addObject:a]; }
        button.menu = [UIMenu menuWithChildren:items]; button.showsMenuAsPrimaryAction = YES; button.changesSelectionAsPrimaryAction = YES;
        [button sizeToFit]; CGRect f = button.frame; f.size.width = MIN(MAX(f.size.width, 60), 220); f.size.height = 36; button.frame = f;
        cell.accessoryView = button;
    }
    return cell;
}
- (BOOL)textFieldShouldReturn:(UITextField *)field { [field resignFirstResponder]; return YES; }
@end

// ---------------- the list of tweaks ----------------
// Two sections: the tweaks compiled into the app, and the ones installed from sources (Sources.m). A tweak of the
// second kind is known by its package identifier; its row shows the package's name and icon.
@implementation TweaksViewController { NSArray<NSString *> *_names; NSArray<NSDictionary *> *_installed; }
- (instancetype)init { return [super initWithStyle:UITableViewStyleInsetGrouped]; }
- (void)viewDidLoad {
    [super viewDidLoad]; self.title = T(@"Tweaks");
    NSMutableArray *switchOnly = [NSMutableArray array], *withSettings = [NSMutableArray array];
    for (NSString *name in rl_tweak_names()) {
        if ([name isEqualToString:@"selftest"] || !rl_tweak_fits(name)) continue;
        [(prefs_schema(name).count ? withSettings : switchOnly) addObject:name];
    }
    if ([withSettings containsObject:@"AppData"] && [withSettings containsObject:@"PullOverX"]) {
        [withSettings removeObject:@"AppData"];
        [withSettings insertObject:@"AppData" atIndex:[withSettings indexOfObject:@"PullOverX"]];
    }
    _names = [switchOnly arrayByAddingObjectsFromArray:withSettings];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(reload) name:SourcesChanged object:nil];
}
- (void)reload {
    NSMutableArray *switchOnly = [NSMutableArray array], *withSettings = [NSMutableArray array];
    for (NSDictionary *package in sources_installed()) {
        if (package[@"app"] || !rl_device_fits(package[@"only"])) continue;
        [(prefs_schema(package[@"id"]).count ? withSettings : switchOnly) addObject:package];
    }
    _installed = [switchOnly arrayByAddingObjectsFromArray:withSettings];
    [self.tableView reloadData];
}
- (void)viewWillAppear:(BOOL)animated { [super viewWillAppear:animated]; [self reload]; }
- (NSInteger)numberOfSectionsInTableView:(UITableView *)tv { return _installed.count ? 2 : 1; }
- (NSInteger)tableView:(UITableView *)tv numberOfRowsInSection:(NSInteger)s { return s ? _installed.count : _names.count; }
- (NSString *)tableView:(UITableView *)tv titleForHeaderInSection:(NSInteger)s { return _installed.count ? (s ? T(@"From sources") : T(@"Built in")) : nil; }
- (NSString *)tableView:(UITableView *)tv titleForFooterInSection:(NSInteger)s {
    return s ? T(@"A tweak from a source starts and stops with its switch. Swipe a row to remove it.")
             : T(@"A switch chooses what the next Inject starts; a tweak that is already running stays until this app ends. Settings apply at once.");
}
- (UITableViewCell *)tableView:(UITableView *)tv cellForRowAtIndexPath:(NSIndexPath *)ip {
    NSDictionary *package = ip.section ? _installed[ip.row] : nil; NSString *name = package ? package[@"id"] : _names[ip.row]; BOOL settings = prefs_schema(name).count > 0;
    UITableViewCell *cell = [[UITableViewCell alloc] initWithStyle:UITableViewCellStyleValue1 reuseIdentifier:nil];
    cell.textLabel.text = package ? (package[@"name"] ?: name) : name;
    // A package whose own code is not in this build says so here instead of looking like a tweak that works.
    NSString *why = nil; BOOL ready = package ? app_tweak_available(name, &why) : YES;
    cell.detailTextLabel.text = !ready ? T(@"Unavailable") : (package[@"version"] ?: nil);
    cell.detailTextLabel.textColor = ready ? UIColor.secondaryLabelColor : UIColor.systemOrangeColor;
    cell.selectionStyle = settings ? UITableViewCellSelectionStyleDefault : UITableViewCellSelectionStyleNone;
    if (package) { cell.imageView.image = [UIImage systemImageNamed:@"puzzlepiece.extension"]; __weak UITableViewCell *weak = cell; NSString *shown = cell.textLabel.text;
        sources_icon(package, ^(UIImage *image) { UITableViewCell *c = weak; if (!image || ![c.textLabel.text isEqualToString:shown]) return;
            UIGraphicsImageRenderer *r = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(32, 32)];
            c.imageView.image = [r imageWithActions:^(UIGraphicsImageRendererContext *x) { [[UIBezierPath bezierPathWithRoundedRect:CGRectMake(0, 0, 32, 32) cornerRadius:7] addClip]; [image drawInRect:CGRectMake(0, 0, 32, 32)]; }];
            [c setNeedsLayout]; }); }
    UISwitch *sw = [UISwitch new]; sw.on = rl_tweak_on(name);
    [sw addAction:[UIAction actionWithHandler:^(UIAction *a) { BOOL on = ((UISwitch *)a.sender).on; rl_tweak_set(name, on);
        if (package) dispatch_async(rl_tweak_queue(), ^{ tweak_script_set_active(name, on); }); }] forControlEvents:UIControlEventValueChanged];
    UIImageView *chevron = [[UIImageView alloc] initWithImage:[UIImage systemImageNamed:@"chevron.right" withConfiguration:[UIImageSymbolConfiguration configurationWithPointSize:13 weight:UIImageSymbolWeightSemibold]]];
    chevron.tintColor = UIColor.tertiaryLabelColor;
    chevron.alpha = settings ? 1 : 0;
    UIStackView *both = [[UIStackView alloc] initWithArrangedSubviews:@[sw, chevron]]; both.spacing = 10; both.alignment = UIStackViewAlignmentCenter;
    CGSize size = [both systemLayoutSizeFittingSize:UILayoutFittingCompressedSize]; both.frame = (CGRect){CGPointZero, size}; cell.accessoryView = both;
    return cell;
}
- (void)tableView:(UITableView *)tv didSelectRowAtIndexPath:(NSIndexPath *)ip {
    [tv deselectRowAtIndexPath:ip animated:YES]; NSString *name = ip.section ? _installed[ip.row][@"id"] : _names[ip.row];
    if (!prefs_schema(name).count) return;
    UIViewController *page = !ip.section && [name isEqualToString:@"AppData"]
        ? [ADPreferencesController new]
        : [[TweakPrefsViewController alloc] initWithTweak:name];
    if (ip.section) page.title = _installed[ip.row][@"name"] ?: name;
    [self.navigationController pushViewController:page animated:YES];
}
- (BOOL)tableView:(UITableView *)tv canEditRowAtIndexPath:(NSIndexPath *)ip { return ip.section == 1; }
- (UISwipeActionsConfiguration *)tableView:(UITableView *)tv trailingSwipeActionsConfigurationForRowAtIndexPath:(NSIndexPath *)ip {
    if (ip.section != 1) return nil; NSString *identifier = _installed[ip.row][@"id"];
    return [UISwipeActionsConfiguration configurationWithActions:@[[UIContextualAction contextualActionWithStyle:UIContextualActionStyleDestructive title:T(@"Remove") handler:^(UIContextualAction *a, UIView *v, void (^done)(BOOL)) { sources_uninstall(identifier); done(YES); }]]];
}
@end
