// Shared occasion list (the frontend has a matching copy in public/js/occasions.js).
const OCCASIONS = {
  newyear:     { label: 'New Year',        defaultMessage: 'May the new year bring you endless joy, good health and dreams come true. Happy New Year!' },
  valentine:   { label: "Valentine's Day", defaultMessage: 'Every moment with you is my favourite. Happy Valentine\'s Day, my love!' },
  birthday:    { label: 'Birthday',        defaultMessage: 'Wishing you a day as wonderful as you are. Happy Birthday! Have the best year ever.' },
  anniversary: { label: 'Anniversary',     defaultMessage: 'Here\'s to love, laughter and happily ever after. Happy Anniversary!' },
  festival:    { label: 'Festival',        defaultMessage: 'May this festival fill your home with light, happiness and prosperity.' },
  special:     { label: 'Special',         defaultMessage: 'You are truly special to me. This little surprise is just for you!' },
};
module.exports = { OCCASIONS };
