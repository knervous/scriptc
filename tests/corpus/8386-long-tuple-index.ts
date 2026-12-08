// A tuple of more than ten elements of one type reads and writes by a runtime index.
const SQUARES = [[1, 1], [2, 4], [3, 9], [4, 16], [5, 25], [6, 36], [7, 49], [8, 64], [9, 81], [10, 100], [11, 121], [12, 144]] as const;
let line = "";
for (let i = 0; i < SQUARES.length; i++) line += `${SQUARES[i]![0]}:${SQUARES[i]![1]} `;
console.log(line);
const slots: [number, number, number, number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
for (let i = 0; i < slots.length; i++) slots[i] = i * i;
console.log(slots.join(","));
