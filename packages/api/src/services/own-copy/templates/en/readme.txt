{{siteName}} on your own server
{{underline}}

This folder holds your whole site: the pages, the pictures, your customers' messages, your
bookings and the tools you use. It runs on any server with Docker and needs nothing from anybody else.

Web address of this copy: {{host}}
Version: {{version}}


What you need
-------------

  A Linux server with 4 GB of memory or more and 20 GB of free disk space
  Docker with the compose plugin, version 2.24 or newer (docs.docker.com/engine/install)
  Ports 80 and 443 free and open


1. Copy the file to the server and unpack it

     tar -xzf {{file}}
     cd {{folder}}/deploy

2. Start it

     docker compose up -d

   The first start downloads the platform and takes a few minutes.

3. Open http://YOUR-SERVER-IP in a browser within 15 minutes and follow the setup.
   Choose the bundled database, and use the email address and password you want to sign in with.

4. Put your site in place

     docker compose exec -u node api node packages/api/dist/cli/own-copy-import.js
     docker compose restart

5. Point {{host}} and www.{{host}} at the server: an A record with the server's IP address, at the
   company you bought the web address from. Your site then answers there. The padlock (HTTPS
   certificate) is issued in the admin: Settings, Infrastructure, Certificates.


Good to know
------------

  Sign in at http://{{host}}/admin with the same email address and password as before.
  Your tools are licensed for {{host}} and every address under it. The key is
  data/licences/site.lic. Keep a copy of it: the tools run with it for as long as you like.
  Newer versions of the tools come as a file like this one. Unpack it over this folder.
  Payment, email and text message accounts came with the site. Send yourself a test message
  before you move your customers over.
  Take a copy of the folders data, backups, public and storage, and of the database, every day.
  The admin does it for you: Settings, Backups.
  This folder opens your site's stored passwords and customer details. Keep it private.
