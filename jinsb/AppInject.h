//  AppInject.h - script tweaks inside ordinary apps (AppInject.m) and the "Apps" tab (AppsUI.m).
//
//  SpringBoard comes first: its engine keeps this app running in the background and opens the other app. Each app
//  that is entered gets an engine of its own (AppEngine/), so its hooks and scripts live beside SpringBoard's.
#import <UIKit/UIKit.h>

@interface TargetApp : NSObject
@property (nonatomic, copy) NSString *bundle, *name, *executable, *path, *container;
@end

NSArray<TargetApp *> *app_list(void);                       // the installed apps a user can see, by name (asks SpringBoard; empty before Inject)
TargetApp *app_describe(NSString *bundle);                  // the app the phone has under that bundle id (alias resolved); nil = none
NSString *app_installed_bundle(NSString *declared);         // the id the phone reports for that bundle id; nil = no app has it
BOOL app_is_running_tweaks(NSString *bundle);               // an engine of this run stands in that app
void app_inject(NSString *bundle, void (^done)(NSString *error));       // done on the main queue; nil = the tweaks run
BOOL app_auto_get(NSString *bundle);                        // "Keep loaded": enter this app again each time it runs
void app_auto_set(NSString *bundle, BOOL on);
void app_auto_start(void);                                  // the background check; once, after Inject
int  app_slots_free(void);                                  // engines of this run that are not used by an app yet
int  app_slots_all(void);
NSArray<NSDictionary *> *app_tweaks(NSString *bundle);      // the installed packages that cover that app
NSArray<NSString *> *app_tweak_targets(NSDictionary *package);   // the apps a package covers ("*" = every app)
BOOL app_tweak_available(NSString *identifier, NSString **why);  // NO + why: the tweak's own code is not there

// switches of a source tweak, whichever process it runs in
void tweak_script_set_active(NSString *identifier, BOOL on);
BOOL tweak_script_is_running(NSString *identifier);
NSString *app_eval(NSString *code);                         // development: a line of JavaScript in the app entered last (Cmd.m)
NSString *app_hook_stats(void);

@interface AppsViewController : UITableViewController
@end
