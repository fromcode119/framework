Newer tools for {{siteName}}
{{underline}}

Web address of your copy: {{host}}
Version: {{version}}

Your pages, pictures, customers and bookings stay exactly as they are. Take a backup first
(Settings, Backups in your admin).

1. Copy this file to your server, into the folder that holds the folder {{folder}}, and unpack it

     tar -xzf {{file}}

2. Restart

     cd {{folder}}/deploy
     docker compose restart

The new key is data/licences/site.lic. The tools in this file keep running with it for as long as
you like.
