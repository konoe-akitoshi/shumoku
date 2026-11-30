---
'@shumoku/core': patch
---

Add the `device-read` capability: a source the host hands devices to read, each with its
credential, that says how each read went (`DeviceReadCapable.readDevices`,
`DeviceReadTarget`, `DeviceReadSnapshot`, `hasDeviceReadCapability`). The Server's SNMP source is
its first user.
