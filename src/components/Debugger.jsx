import React, { useEffect } from 'react';
import * as HeroUI from "@heroui/react";

const Debugger = () => {
  useEffect(() => {
    console.log('HeroUI Exports:', Object.keys(HeroUI));
  }, []);
  return <div className="text-white">Check Console for HeroUI Exports</div>;
};

export default Debugger;
