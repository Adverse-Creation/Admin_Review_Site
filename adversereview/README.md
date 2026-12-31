# Adverse Card Manager

Adverse Creation ke pre-printed Google review cards ka admin panel. QR aur NFC par ek permanent card URL hota hai. Shop ka link update karte hi uske sab active cards naya destination kholte hain. Link Google review, Instagram, website, kuch bhi ho sakta hai (http/https).

## Local setup

1. Node 22.12+ aur MongoDB Atlas ya local MongoDB replica set use karo. Atomic batch creation ke liye transactions chahiye. Atlas par apne computer ka IP allow karo.
2. `backend` aur `frontend` folders mein alag-alag `npm ci` chalao. Naye setup ke liye `backend/.env.example` ko `backend/.env` mein copy karo. Database aur login settings backend mein rakho.
3. `MONGODB_URI` mein database name bhi do, jaise `mongodb://127.0.0.1:27017/adverse_card_manager`. Atlas ke liye apna SRV connection string use karo.
4. Backend folder mein `npm run hash` chalao. Hidden prompt mein password type karo aur output ko `ADMIN_PASSWORD_HASH` mein paste karo. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` se `SESSION_SECRET` banao.
5. Backend ke `PUBLIC_BASE_URL` aur `PORT` mein wahi local port do. `adversereview` se do terminals kholo. Pehle mein `cd backend` aur `npm run dev` chalao. Dusre mein `cd frontend` aur `npm run dev` chalao. http://localhost:5173/admin kholo. Vite backend ke configured port par API, scan aur health requests bhejta hai.
6. Built app ke liye frontend mein `npm run build` aur backend mein `npm start` chalao. Configured Express port par `/admin` kholo.

## Counter par activation

Cards → batch size (1–100) → Create batch. Naye cards selected milenge. Export ZIP mein har card ka SVG aur matching manifest.csv hai. QR ka white border preserve karo. Phone ki NFC-writing app mein matching NFC URL ko URL record ke roop mein likho. Card Setup mein single QR download, Copy NFC URL aur Test card bhi hain.

Card select karo → existing shop choose karo ya Add new shop mein naam aur redirect link bharo → save karo. Address optional hai. Link koi bhi web link ho sakta hai; `https://` na likho to apne aap lag jaata hai. Unassign karne ke liye shop dropdown mein Unassigned save karo. Disable karne par number reserved rehta hai. Permanent delete ke baad woh printed card kaam nahi karta aur uska number dobara kabhi use nahi hota. Shop delete karne se pehle uske cards hatao ya reassign karo.

## Password

Admin panel → Password se badlo. Badalne par baaki devices sign out ho jaate hain. Password bhool gaye to `npm run hash` se naya hash banao, `ADMIN_PASSWORD_HASH` mein set karo aur restart karo; woh database wale password ko override kar deta hai.

## Render par ek service

- Repo connect karke Node Web Service banao. Root Directory woh folder hai jismein `backend` aur `frontend` hain (is workspace mein `adversereview`). Build Command `npm --prefix backend ci --omit=dev && npm --prefix frontend ci --include=dev && npm --prefix frontend run build`, Start Command `npm --prefix backend start`, Health Check Path `/health`.
- Render → Environment mein `NODE_ENV=production`, Atlas ka `MONGODB_URI`, `ADMIN_PASSWORD_HASH` aur strong `SESSION_SECRET` set karo. Atlas user ko app database mein read/write do aur Render ke outbound IPs ko Atlas Network Access mein allow karo. Render apna PORT deta hai.
- Settings → Custom Domains mein apna subdomain add karo, DNS provider par Render ke diye record set karo aur Verify karo. HTTPS certificate active hone do. [Render custom domains](https://render.com/docs/custom-domains)
- **Print karne se pehle** Render → Environment → `PUBLIC_BASE_URL` mein final HTTPS origin set karo, jaise `https://go.adversecreation.in` (domain tumhara aur verified hona chahiye). End mein slash ya path mat lagao. Redeploy karo, isi domain par login karo, ek QR scan karke check karo. Domain badalne par pehle se printed links purane domain par jaate rahenge.

Login rate limit client IP par chalta hai. Aage Vercel jaisa extra proxy ho to sabka IP ek dikh sakta hai. Ek galat password daalo, server log mein `Failed login from <ip>` dekho; agar woh tumhara IP nahi hai to `TRUST_PROXY` badhao (2, phir 3).

## Backup

Database mein hi card → shop → link ki mapping hai. Data gaya to printed cards kaam nahi karenge. Atlas backup on karo ya regular `mongodump` lo.

## Health aur external monitoring

`GET /health` bina login ke `{"status":"ok"}` deta hai. Render par server start hone ke baad backend har 10 minute mein `RENDER_EXTERNAL_URL` ke `/health` par GET request bhejta hai. Agar service pehle se so rahi hai, use jagane ke liye bahar se request chahiye.

Render Free par 15 minute idle rehne se service sleep kar sakti hai. Agli request par cold start lag sakta hai. Monthly instance hours, bandwidth aur build limits lagu hain. Monitor guaranteed uptime nahi deta. [Render Free limits](https://render.com/docs/free)

## Verification

Frontend folder mein `npm run build` aur backend folder mein `npm test` chalao. Test installed Google Chrome aur ek temporary local MongoDB replica set use karta hai. `mongod` PATH par hona chahiye ya `MONGOD_BINARY` mein uska executable path do. Test apna database aur process banata hai, server restart karta hai aur Chrome mein edit, refresh aur delete check karta hai.
