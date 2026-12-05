#define MyAppName "Taguette"
#define MyAppVersion "1.5.2"
#define MyAppPublisher "JoaQDA (based on Taguette, by Remi Rampin and Taguette contributors)"
#define MyAppURL "https://www.taguette.org/"
#define MyAppExeName "joaqda.exe"

[Setup]
AppId={{7C3D2A51-9B64-4E0F-A8D2-5E1B6F40C9A3}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\JoaQDA
DisableProgramGroupPage=yes
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile=..\LICENSE.txt
OutputBaseFilename=joaqda-setup
SetupIconFile=..\..\src\joaqda\ui\static\favicon.ico
Compression=lzma
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\..\dist\joaqda\ocr\*"; DestDir: "{app}\ocr"; Flags: recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "..\..\dist\joaqda\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
