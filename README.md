# Maktabim

O‘zbekcha maktab boshqaruv ilovasi. Node.js/Express serveri va PostgreSQL bazasidan foydalanadi.

## Ishga tushirish

```sh
npm install
DATABASE_URL='postgres://...' npm start
```

`http://localhost:3000` interfeysni, `/api/health` esa server va baza holatini ko‘rsatadi. Server ishga tushganda jadvallarni yaratadi va dastlabki demo ma’lumotlarini bir marta kiritadi.

## Bo‘limlar

- Boshqaruv paneli, o‘quvchilar, o‘qituvchilar va sinflar
- Davomat, baholar, haftalik dars jadvali va xabarlar
- A, B, D sinf bo‘limlarini avtomatik yaratish; 1–11-sinflar uchun E va keyingi harflarni qo‘shish
- 5 000 tagacha o‘quvchini CSV orqali import qilish, ro‘yxatlarni CSV formatida eksport qilish
- Direktor, o‘qituvchi, o‘quvchi, ota-ona va xodimlar uchun rolga qarab kirish; direktor foydalanuvchi hisoblarini ochadi va boshqaradi
- O‘quvchi/o‘qituvchi profillari: baholar, davomat, darslar va saqlangan faollik tarixi
- Fanlar katalogi, biriktirilgan sinflarga mos o‘qituvchi paneli va sinfga bog‘langan ota-ona/o‘quvchi paneli
- Maktab ma’lumotlarini Postgres’da saqlash va admin paroli orqali API’larni himoyalash
- Ichki scrollli jadvallar, mobilga mos ekran va maktab miqyosidagi katta ro‘yxatlar uchun qidiruv
- REST API: `/api/students`, `/api/teachers`, `/api/classes`, `/api/attendance`, `/api/grades`, `/api/lessons`, `/api/messages`

Ilova Render’da `DATABASE_URL` muhit o‘zgaruvchisi bilan ishga tushadi.
