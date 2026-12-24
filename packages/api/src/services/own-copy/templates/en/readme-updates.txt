Newer tools for {{siteName}}
{{underline}}

Web address of your copy: {{host}}
Made for platform version: {{version}}

Your pages, pictures, customers and bookings stay exactly as they are. Take a backup first
(Settings, Backups in your admin).

Your site installs new platform versions by itself. Look in Settings, Updates in your admin: it
should say {{version}} or newer before you go on. If it is older, press the update there first.

1. Copy this file to your server, into the folder that holds the folder {{folder}}, and unpack it

     tar -xzf {{file}}

2. Restart

     cd {{folder}}/deploy
     docker compose restart

The new key is data/licences/site.lic. The tools in this file keep running with it for as long as
you like.
