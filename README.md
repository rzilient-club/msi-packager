msi-packager
===

Build MSI (Windows Installer) packages on Mac and Linux.

The installer has no wizard. Users just run the installer and your app will be installed and shortcuts created.

## Requirements

You must have `wixl` from [`msitools`](https://wiki.gnome.org/msitools) available in your path.

### Mac

```bash
$ brew install msitools
```

### Linux

```bash
# ubuntu / debian
$ sudo apt-get install wixl
```

```bash
# older ubuntu / debian
$ sudo apt-get install msitools
```


## Install [via npm](https://www.npmjs.com/package/msi-packager)

```bash
$ npm install msi-packager
```

## Node Example

```js
var createMsi = require('./')

var options = {

  // required
  source: '/Users/matt/Code/loop/loopjs-packager/build/Loop Drop-win32',
  output: '/Users/matt/Code/loop/loopjs-packager/releases/Loop Drop v1.0.0.msi',
  name: 'Loop Drop',
  upgradeCode: 'YOUR-GUID-HERE',
  version: '1.0.0',
  manufacturer: 'loopjs.com',
  iconPath: '/Users/matt/Code/loop/loopjs-packager/icon.ico',
  executable: 'Loop Drop.exe',

  // optional
  description: "Some description",
  arch: 'x86',
  localInstall: true

}

createMsi(options, function (err) {
  if (err) throw err
  console.log('Outputed to ' + options.output)
})
```

## Local User vs Machine Install

By default the app will be installed for all users under **Program Files**.

If you specify `localInstall: true` as an option, the app will be installed to the user's AppData folder. This allows non-admin users to install your app. 

## Windows Service Install

Instead of creating shortcuts or launching the app after install, the executable
can be registered and started as a Windows service. Set `serviceName` (or
`--service-name`) and the file named by `executable` is registered as an
`ownProcess`, auto-start, `LocalSystem` service via the MSI `ServiceInstall`/
`ServiceControl` tables. The service is started on install and stopped + removed
on uninstall by Windows Installer itself — no custom launcher or scheduled task.

When `serviceName` is set the `runAfter`/`startup` launch behaviour is disabled.

`wixl` does not support `<ServiceConfig>`, so failure recovery (restart on crash)
is configured by a deferred, non-impersonated `sc.exe failure` custom action that
runs after `StartServices`.

Service options (all optional except `serviceName`):

```
--service-name           Register --executable as a Windows service with this name
--service-display-name   Service display name (defaults to --service-name)
--service-description     Service description
--service-args           Arguments appended to the service ImagePath
                         (e.g. ' --config "[INSTALLDIR]app.conf"')
--service-restart-ms     SCM restart delay in ms on failure (default 60000)
--service-reset-sec      SCM failure-count reset period in seconds (default 10)
```

## CLI

```bash
Usage: msi-packager <source> <output> [options]

source     Directory containing app to package
output     write output .msi to this path

Options:
   -n, --name           
   -v, --version        Specify application version
   -m, --manufacturer   
   -a, --arch           Specify the target architecture: x86 or x64 (optional)
   -u, --upgrade-code   Specify GUID to use for upgrading from other versions
   -i, --icon           Specify an icon to use on shortcuts and installer
   -e, --executable     Specify file to create shortcuts for
   -l, --local          Install per user (no administrator rights required)
```

All options are required except for `--local` and `--arch`.
