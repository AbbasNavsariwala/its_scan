/*
  1. Generate a bcrypt hash for your temporary password:

     cd api
     npm install
     node scripts/hash-password.mjs "YourTempPassword123"

  2. Replace the placeholders below.
  3. Run this script once.
*/

DECLARE @gmail_id NVARCHAR(255) = 'replace.with.your@gmail.com';
DECLARE @display_name NVARCHAR(255) = 'First Admin';
DECLARE @temp_password_hash NVARCHAR(255) = 'replace-with-bcrypt-hash';

IF NOT EXISTS (SELECT 1 FROM dbo.app_users WHERE gmail_id = @gmail_id)
BEGIN
  INSERT INTO dbo.app_users (gmail_id, display_name, role, temp_password_hash, active)
  VALUES (@gmail_id, @display_name, 'admin', @temp_password_hash, 1);
END
ELSE
BEGIN
  UPDATE dbo.app_users
  SET display_name = @display_name,
      role = 'admin',
      temp_password_hash = @temp_password_hash,
      active = 1,
      updated_at = SYSUTCDATETIME()
  WHERE gmail_id = @gmail_id;
END;
