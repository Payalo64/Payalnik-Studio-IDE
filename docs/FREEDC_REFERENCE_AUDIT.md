# FreeDC reference audit — supplied 04_08_2026 archive

Static inspection only. No original executable was run. The archive contains 1,144 files and 160,774,806 bytes of uncompressed data. FreeDC.dll is a managed .NET GUI assembly; runtimeconfig targets .NET 10 and WindowsDesktop 10. Portable Roslyn PDB exposes source filenames, not complete source. No first-party source or first-party redistribution license was established in the inspected archive.

## Confirmed evidence and parity priorities

- BoardSelectionDialog, TargetBoardDefinition, ESP8266Board: board selection. BoardPickerAssets contains ESP32, ESP32-C3-SUPERMINI, ESP8266, NANO images. Portable CLI script installs esp8266:esp8266, esp32:esp32, arduino:avr, lgt8fx:avr. Exact board variants require verification.
- FBDToESP8266Converter, FBDEngine, FBDElements, VisualBlock, FbdJson: FBD and code generation; native project format is not yet established.
- MacroExpansionService, MacroInputElement, MacroOutputElement, ProjectMacrosTree: reusable project macros.
- OnlineDebugSession, OnlineDebugProbeResult, ApplyOnlineValueToElement: device feedback and online debugging.
- WiringDiagramWindow, BuildWiringDiagramModulesForCurrentProgram: wiring visualization.
- RecordUndoSnapshot, Redo, AlignSelectedElements, ArrangeSelectedElementsByColumns: editor productivity.
- ExampleCatalog, ElementHelpCatalog, LocalizationService, ThemeManager: examples, contextual help, localization and theming.
- Lcd1602EditorWindow, OledEditorWindow, RoundTftEditorWindow, Tm1637EditorWindow: specialized display editors.
- Pcf8574SetupDialog, Max485SettingsDialog, ModbusReadFunction, ModbusWriteFunction, McuLinkDialog, NetworkVariableDialog: expansion and communication.
- Aht20Bmp280Element, Dht11Element, Ds18b20Element, L3g4200dElement, EncoderElement, AnalogPercentElement: sensor and conversion blocks.
- HysteresisControllerElement, PidControllerElement, ServoElement, ServoABElement, Stepper28BYJ48Element, Tb6600StepperElement, StepperCalibrationElement, StepperPointsElement, StepperRunnerElement: control and actuator blocks.
- Ws2812Element, DfPlayerMiniElement, SdCardLogElement: lighting, audio, data storage.
- ExportGeneratedSketch, ExportSchemePdf_Click, ExportSchemePng_Click: sketch and scheme exports.
- ArduinoCompiler, FirmwareBuilder, ESP8266DirectUploader, ESP8266Flasher, COMPortTester, DriverInstaller: build, serial and flash tools.
- JarvisSettingsService, SoundEffects: optional sound UX. Do not copy voices or artwork.

The names are evidence of symbols present, not proof that all features function or a count of unique blocks. Do not distribute FreeDC proprietary assembly, extracted code, images, sounds or third-party binaries without checking licenses.

## Implementation roadmap

1. Library catalog and independently implemented editor improvements: searchable categories, undo/redo, templates, wiring diagram.
2. Board/backend parity: Arduino CLI as an optional backend with separate tool installation; ESP8266, ESP32-C3, AVR Nano and LGT8FX after pin and firmware verification.
3. Reusable typed macros and versioned project schema; inspect sample files before promising FreeDC import.
4. Hardware blocks: sensors, displays, encoders, addressable LEDs, serial protocols, SD logging. Separate hardware capability checks, codegen and simulator behavior.
5. Online debug via versioned telemetry protocol; optional read-only monitoring first.
6. Dedicated display editing plus existing LVGL Designer and virtual instruments.
7. Control blocks with explicit units, saturation and safety defaults.
8. CI tests for actual generated firmware per target, dependency versioning and licensed packaging.

No claim of full decompilation, binary compatibility, or FreeDC code reuse.
