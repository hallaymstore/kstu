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
- REST API: `/api/students`, `/api/teachers`, `/api/classes`, `/api/attendance`, `/api/grades`, `/api/lessons`, `/api/messages`
- O‘quvchilar ro‘yxatidan qidirish va bazaga yangi o‘quvchi qo‘shish

Ilova Render’da `DATABASE_URL` muhit o‘zgaruvchisi bilan ishga tushadi.
