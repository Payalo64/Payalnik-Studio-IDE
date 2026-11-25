# Changelog

## 0.7.2-alpha.1 (unreleased)

- Add DHT11, DHT22 and DS18B20 sensor blocks and virtual measurements.
- Validate nominal sensor ranges in the simulator and generated Arduino C++.
- Reject non-finite UI readings; retain the last valid physical reading after a failed measurement.
- Support shared DHT temperature/humidity GPIO and nonblocking DS18B20 conversion.
- Add 15 regression tests covering simulation, generated code and GPIO validation.
- Synchronize npm, Tauri and Rust version metadata.

Validation pending: CI, Windows EXE/MSI packaging and physical sensor testing.
