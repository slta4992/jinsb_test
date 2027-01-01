TARGET := iphone:clang:latest:15.0
ARCHS = arm64 arm64e
INSTALL_TARGET_PROCESSES = WhatsApp

include $(THEOS)/makefiles/common.mk

TWEAK_NAME = SultanWatusi

# The same file the plain-clang build uses: it carries no SDK headers, and
# SULTAN_THEOS switches it over to the real objc/Foundation declarations.
SultanWatusi_FILES = SultanWatusi/sultan_tweak.c
SultanWatusi_CFLAGS = -DSULTAN_THEOS -O2 -Wno-builtin-requires-header
SultanWatusi_FRAMEWORKS = Foundation UIKit

include $(THEOS_MAKE_PATH)/tweak.mk

after-SultanWatusi-stage::
	@true
