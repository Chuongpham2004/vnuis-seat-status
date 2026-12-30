-- =====================================================================
-- V7: IoT is simulation only. A-01 was reserved for a physical ESP32; it
-- is now a virtual seat like the other 59.
-- =====================================================================
UPDATE iot_devices SET device_id = 'SIM-A01', is_simulated = TRUE WHERE device_id = 'ESP32-A01';
