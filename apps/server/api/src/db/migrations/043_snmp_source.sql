-- The device read is a source like any other: the SNMP source. The built-in `deep-read` row
-- becomes a data source of type `snmp`, shown and attachable like the rest; its id, its
-- attachments (first in the order, where the built-in stood) and its contributions stay as they
-- are, so nothing read is lost.
UPDATE data_sources SET type = 'snmp', name = 'SNMP' WHERE type = 'deep-read';
