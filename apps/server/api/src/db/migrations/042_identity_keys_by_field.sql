-- The identity rows are named by the configuration field they come from: a node's `address`
-- (was `mgmtIp`), a port's `name` (was `ifName`), and a source's own ids `vendorId:<ns>` in the
-- registry as in the contribution store (was `vendor:<ns>`). A row that would collide with one
-- already under the new name is a duplicate of it and is dropped.
UPDATE OR IGNORE entity_identity_key SET key = 'address' WHERE key = 'mgmtIp';
DELETE FROM entity_identity_key WHERE key = 'mgmtIp';
UPDATE OR IGNORE entity_identity_key SET key = 'name' WHERE key = 'ifName';
DELETE FROM entity_identity_key WHERE key = 'ifName';
UPDATE OR IGNORE entity_identity_key SET key = 'vendorId:' || substr(key, 8) WHERE key LIKE 'vendor:%';
DELETE FROM entity_identity_key WHERE key LIKE 'vendor:%';

UPDATE OR IGNORE contribution_identity SET key_type = 'name' WHERE key_type = 'ifName';
DELETE FROM contribution_identity WHERE key_type = 'ifName';
