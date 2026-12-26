// Small USB helper for camera.py: lists USB cameras and sends them standard control requests.
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/IOKitLib.h>
#include <IOKit/usb/IOUSBLib.h>
#include <string.h>

typedef IOUSBDeviceInterface182 **Dev;

static Dev device_for(io_service_t s) {
  IOCFPlugInInterface **plug = NULL; SInt32 score; Dev dev = NULL;
  if (IOCreatePlugInInterfaceForService(s, kIOUSBDeviceUserClientTypeID, kIOCFPlugInInterfaceID, &plug, &score) || !plug) return NULL;
  (*plug)->QueryInterface(plug, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID182), (LPVOID *)&dev);
  (*plug)->Release(plug);
  return dev;
}

// Opens the index-th USB device. Returns NULL past the end; *ok is 0 for a device that cannot be reached.
void *usb_open(int index, int *ok, uint16_t *vid, uint16_t *pid) {
  io_iterator_t it; io_service_t s; void *out = NULL; *ok = 0;
  if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOUSBHostDevice"), &it)) return NULL;
  for (int i = 0; (s = IOIteratorNext(it)); i++) {
    if (i == index) {
      Dev d = device_for(s);
      if (d) { (*d)->GetDeviceVendor(d, vid); (*d)->GetDeviceProduct(d, pid); *ok = 1; out = d; }
      else out = (void *)-1;
    }
    IOObjectRelease(s);
    if (out) break;
  }
  IOObjectRelease(it);
  return out;
}

int usb_config(void *p, uint8_t *buf, int max) {
  Dev d = p; IOUSBConfigurationDescriptorPtr c = NULL;
  if ((*d)->GetConfigurationDescriptorPtr(d, 0, &c) || !c) return 0;
  int n = USBToHostWord(c->wTotalLength); if (n > max) n = max;
  memcpy(buf, c, n);
  return n;
}

int usb_control(void *p, uint8_t type, uint8_t request, uint16_t value, uint16_t index, uint8_t *data, uint16_t len) {
  Dev d = p;
  IOUSBDevRequestTO r = { .bmRequestType = type, .bRequest = request, .wValue = value, .wIndex = index, .wLength = len, .pData = data, .noDataTimeout = 800, .completionTimeout = 800 };
  return (*d)->DeviceRequestTO(d, &r);
}

void usb_close(void *p) { Dev d = p; (*d)->Release(d); }
