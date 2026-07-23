var fs = require('fs')
var map = require('async-each')
var join = require('path').join
var el = require('./lib/hyperxml')

module.exports = generateXml

function generateXml(options, cb) {
  getComponents('.', options, function(err, components, ids) {
    if (err) return cb(err)

    var optionsWithIds = Object.create(options)
    optionsWithIds.componentIds = ids

    cb(null, installerFor(components, optionsWithIds).toXml({pretty: true}))
  })
}

function installerFor (components, options) {
  return el('Wix', {
    xmlns: 'http://schemas.microsoft.com/wix/2006/wi'
  }, [

    el('Product', {
      Id: '*',
      Name: options.name,
      UpgradeCode: options.upgradeCode,
      Language: '1033',
      Codepage: '1252',
      Version: options.version,
      Manufacturer: options.manufacturer
    }, [

      el('Property', {
        Id: 'PREVIOUSVERSIONSINSTALLED',
        Secure: 'yes'
      }),

      el('Upgrade', {
        Id: options.upgradeCode
      }, [
        el('UpgradeVersion', {
          Minimum: '0.0.0',
          Property: "PREVIOUSVERSIONSINSTALLED",
          IncludeMinimum: "yes",
          IncludeMaximum: "no"
        })
      ]),

      (options.runAfter && !options.serviceName) ? el('Property', {
        Id: "cmd",
        Value: options.startup ? "schtasks.exe" : "cmd.exe"
      }) : "",

      (options.runAfter && !options.serviceName) ? el('CustomAction', {
        Id: "LaunchApplication",
        ExeCommand: options.startup
            ? "/create /tn \""+options.name+"\" /tr \"%programfiles%\\"+(options.directory || options.name)+"\\"+options.executable+"\" /f /sc onstart"
            : "/c start \"\" \"%programfiles%\\"+(options.directory || options.name)+"\\"+options.executable+"\"",
        Execute: options.startup ? "deferred" : "immediate",
        Property: "cmd",
        Impersonate: "yes",
        Return: "asyncNoWait"
      }) : "",

      // Windows service failure recovery: wixl does not support <ServiceConfig>,
      // so the SCM restart action is configured via a deferred, non-impersonated
      // (SYSTEM, windowless) sc.exe custom action after the service is started.
      options.serviceName ? el('Property', {
        Id: "SetServiceRecovery",
        Value: "C:\\Windows\\System32\\sc.exe"
      }) : "",

      options.serviceName ? el('CustomAction', {
        Id: "SetServiceRecovery",
        Property: "SetServiceRecovery",
        ExeCommand: "failure " + options.serviceName +
            " reset= " + (options.serviceResetSec || "10") +
            " actions= restart/" + (options.serviceRestartMs || "60000"),
        Execute: "deferred",
        Impersonate: "no",
        Return: "ignore"
      }) : "",

      el('InstallExecuteSequence', [
        el('RemoveExistingProducts', {
          Before: "InstallInitialize"
        }),
        (options.runAfter && !options.serviceName) ? el('Custom', options.startup ? {
          Action: 'LaunchApplication',
          Before: 'InstallFinalize'
        } : {
          Action: 'LaunchApplication',
          After: 'InstallFinalize'
        }, ["NOT Installed"]) : "",
        options.serviceName ? el('Custom', {
          Action: 'SetServiceRecovery',
          After: 'StartServices'
        }, ["NOT Installed"]) : ""
      ]),

      el('Package', {
        InstallerVersion: "200",
        Compressed: "yes",
        Comments: "Windows Installer Package",
        InstallScope: options.localInstall ? "perUser" : "perMachine"
      }),

      el('Media', {
        Id: '1',
        Cabinet: 'app.cab',
        EmbedCab: 'yes'
      }),

      el('Icon', {
        Id: "icon.ico",
        SourceFile: options.iconPath
      }),

      el('Property', {
        Id: 'ARPPRODUCTICON',
        Value: 'icon.ico'
      }),

      el('Directory', {
        Id: 'TARGETDIR', 
        Name: 'SourceDir'
      }, [
        el('Directory', {
          Id: getProgramsFolder(options), 
        }, [
          el('Directory', {
            Id: 'INSTALLDIR',
            Name: options.directory || options.name,
          }, components)
        ])
      ]),

      el('Feature', {
        Id: 'App',
        Level: '1'
      }, options.componentIds.map(function(id) {
        return el('ComponentRef', { Id: id })
      }))

    ])
  ])
}

function getComponents (path, options, cb) {
  var fullPath = join(options.source, path)
  var ids = []

  fs.readdir(fullPath, function (err, entries) {
    if (err) return cb(err)
    entries = entries.filter(function(entry) {
      return entry !== '.DS_Store'
    })
    map(entries, function (entry, next) {
      var subPath = join(path, entry)
      fs.stat(join(fullPath, entry), function(err, stats) {
        if (err) return next(err)
        if (stats.isDirectory()) {
          getComponents(subPath, options, function(err, components, subIds) {
            if (err) return next(err)
            ids.push.apply(ids, subIds)
            next(null, el('Directory', {
              Id: escapeId(subPath),
              Name: entry
            }, components))
          })
        } else {
          var id = escapeId(subPath)
          ids.push(id)
          
          entry = entry.replace(new RegExp('\\$', 'g'), '$$$$')
          var isServiceExe = options.serviceName && subPath === options.executable
          var fileAttrs = {
            Id: id,
            Source: join(fullPath, entry),
            Name: entry
          }
          // A component hosting a ServiceInstall must have the service exe as its key path
          if (isServiceExe) fileAttrs.KeyPath = 'yes'
          var items = [
            el('File', fileAttrs)
          ]

          if (isServiceExe) {
            var svcAttrs = {
              Id: 'ServiceInstall',
              Name: options.serviceName,
              DisplayName: options.serviceDisplayName || options.serviceName,
              Type: 'ownProcess',
              Start: 'auto',
              ErrorControl: 'normal',
              Account: 'LocalSystem',
              Vital: 'yes'
            }
            if (options.serviceDescription) svcAttrs.Description = options.serviceDescription
            if (options.serviceArgs) svcAttrs.Arguments = options.serviceArgs
            items.push(el('ServiceInstall', svcAttrs), el('ServiceControl', {
              Id: 'ServiceControl',
              Name: options.serviceName,
              Start: 'install',
              Stop: 'both',
              Remove: 'uninstall',
              Wait: 'no'
            }))
          }

          if (options.shorcut  === true && subPath === options.executable) {
            items.push(el('Shortcut', {
              Id: 'StartMenuShortcut',
              Advertise: 'yes',
              Icon: 'icon.ico',
              Name: options.name,
              Directory: 'ProgramMenuFolder',
              WorkingDirectory: 'INSTALLDIR',
              Description: options.description || ''
            }), el('Shortcut', {
              Id: 'DesktopShortcut',
              Advertise: 'yes',
              Icon: 'icon.ico',
              Name: options.name,
              Directory: 'DesktopFolder',
              WorkingDirectory: 'INSTALLDIR',
              Description: options.description || ''
            }))
          }

          next(null, el('Component', {
            Id: id,
            Guid: '*'
          }, items))
        }
      })
    }, function (err, components) {
      if (err) return cb(err)
      cb(null, components, ids)
    })
  })
}

function getProgramsFolder (options) {
  if (options.localInstall) {
    return 'LocalAppDataFolder'
  } else {
    if (options.arch === 'x64') {
      return 'ProgramFiles64Folder'
    } else {
      return 'ProgramFilesFolder'
    }
  }
}

function escapeId (id) {
  return encodeURIComponent(id)
}
